import { afterAll, beforeAll, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import type { Page } from 'playwright-core';
import { BrowserService } from './service';
import { pasteOnPage } from './service-paste';
import { BrowserInputQueue } from './service-input';

const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
let service: BrowserService;
let directory: string;
let server: Server;
let page: Page;
let origin: string;

beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'sage-paste-tests-'));
    service = new BrowserService(directory, () => {});
    server = createServer((request, response) => {
        response.setHeader('content-type', 'text/html');
        response.end(`<input id="password" type="password"><input id="text"><textarea id="editor"></textarea><div id="rich" contenteditable="true">Edit</div><input id="file" type="file"><div id="shadow"></div>`);
    });
    await new Promise<void>((resolve) => server.listen(0, resolve));
    const address = server.address();
    origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
    await service.dispatch('paste', { op: 'navigate', url: origin });
    page = (service as unknown as { tabs: Map<string, { page: Page }> }).tabs.get('paste')!.page;
});
afterAll(async () => {
    await service.shutdown();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(directory, { recursive: true, force: true });
});

it('pastes a fake password exactly once, replaces selection and never echoes it in response', async () => {
    await page.locator('#password').fill('old');
    await page.locator('#password').selectText();
    const result = await service.dispatch('paste', { op: 'paste', content: { kind: 'text', text: 'synthetic-p@ss 123' } });
    expect(result).toEqual({ ok: true });
    expect(await page.locator('#password').inputValue()).toBe('synthetic-p@ss 123');
});

it('lets text paste handlers own insertion without duplicating it', async () => {
    await page.locator('#text').evaluate((input: HTMLInputElement) => input.addEventListener('paste', (event) => {
        event.preventDefault(); input.value = `handled:${event.clipboardData?.getData('text/plain')}`;
    }, { once: true }));
    await page.locator('#text').focus();
    expect(await pasteOnPage(page, { kind: 'text', text: 'one' })).toEqual({ ok: true });
    expect(await page.locator('#text').inputValue()).toBe('handled:one');
});

it('delivers an image File to the focused cross-origin iframe, not the parent', async () => {
    await page.evaluate((url) => {
        const iframe = document.createElement('iframe'); iframe.src = url; document.body.append(iframe);
    }, origin.replace('127.0.0.1', 'localhost'));
    const editor = page.frameLocator('iframe').locator('#editor');
    await editor.waitFor();
    await editor.evaluate((input: HTMLTextAreaElement) => input.addEventListener('paste', (event) => {
        event.preventDefault();
        const file = event.clipboardData?.files[0];
        input.value = file ? `${file.name}:${file.type}:${file.size}` : 'missing';
    }));
    await editor.focus();
    expect(await pasteOnPage(page, { kind: 'image', mimeType: 'image/png', base64: PNG })).toEqual({ ok: true });
    expect(await editor.inputValue()).toBe(`pasted-image.png:image/png:${Buffer.from(PNG, 'base64').length}`);
    await page.locator('iframe').evaluate((frame) => frame.remove());
});

it('follows shadow-root focus for ordinary text insertion', async () => {
    await page.locator('#shadow').evaluate((host) => {
        const shadow = host.attachShadow({ mode: 'open' }); shadow.innerHTML = '<input id="nested">';
    });
    await page.locator('#nested').focus();
    expect(await pasteOnPage(page, { kind: 'text', text: 'shadow text' })).toEqual({ ok: true });
    expect(await page.locator('#nested').inputValue()).toBe('shadow text');
});

it('inserts an image into an ordinary rich-text editor', async () => {
    await page.locator('#rich').focus();
    expect(await pasteOnPage(page, { kind: 'image', mimeType: 'image/png', base64: PNG })).toEqual({ ok: true });
    expect(await page.locator('#rich img').count()).toBe(1);
});

it('fills a focused file upload and fires change', async () => {
    await page.locator('#file').evaluate((input) => input.addEventListener('change', () => input.setAttribute('data-changed', 'yes')));
    await page.locator('#file').focus();
    expect(await pasteOnPage(page, { kind: 'image', mimeType: 'image/png', base64: PNG })).toEqual({ ok: true });
    expect(await page.locator('#file').getAttribute('data-changed')).toBe('yes');
    expect(await page.locator('#file').evaluate((input: HTMLInputElement) => input.files?.[0]?.type)).toBe('image/png');
});

it('reports unsupported image targets and rejects malformed images without payload echo', async () => {
    await page.locator('#password').focus();
    const unsupported = await pasteOnPage(page, { kind: 'image', mimeType: 'image/png', base64: PNG });
    expect(unsupported.ok).toBe(false);
    const invalid = await pasteOnPage(page, { kind: 'image', mimeType: 'image/png', base64: Buffer.from('private-invalid-image').toString('base64') });
    expect(invalid.ok).toBe(false);
    expect(JSON.stringify(invalid)).not.toContain('private');
    expect(invalid.snapshot).toBeUndefined();
});

it('orders paste between preceding focus input and following keyboard input', async () => {
    await page.locator('#editor').fill('');
    await page.locator('#editor').focus();
    const input = new BrowserInputQueue(() => page);
    const first = input.enqueue({ kind: 'key', type: 'char', text: 'before ' });
    const paste = input.run(() => pasteOnPage(page, { kind: 'text', text: 'paste ' }));
    const last = input.enqueue({ kind: 'key', type: 'char', text: 'after' });
    await Promise.all([first, paste, last]);
    expect(await page.locator('#editor').inputValue()).toBe('before paste after');
});
