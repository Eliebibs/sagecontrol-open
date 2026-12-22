import { afterAll, beforeAll, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContext } from 'playwright-core';
import { BrowserService } from './service';
import { loginImportEnvironment } from './login-import-runner';

type ContextState = Awaited<ReturnType<BrowserContext['storageState']>>;
let directory: string;
let service: BrowserService;
let server: Server;
let origin: string;
let jarPath: string;

function importedSession(value: string): ContextState {
    return { cookies: [{ name: 'synthetic-session', value, domain: '127.0.0.1', path: '/', expires: -1,
        httpOnly: false, secure: false, sameSite: 'Lax' }], origins: [] };
}

function replaceJar(value: string): void {
    const temporary = `${jarPath}.test-import`;
    writeFileSync(temporary, JSON.stringify(importedSession(value)), { mode: 0o600 });
    renameSync(temporary, jarPath);
}

beforeAll(async () => {
    directory = mkdtempSync(join(tmpdir(), 'sage-shared-cookie-tests-'));
    jarPath = join(directory, 'storage-state.json');
    service = new BrowserService(directory, () => { });
    server = createServer((request, response) => {
        const authenticated = request.headers.cookie?.includes('synthetic-session=fresh-import') ?? false;
        response.writeHead(200, { 'content-type': 'text/html' });
        response.end(`<title>${authenticated ? 'Authenticated' : 'Sign in'}</title><h1>${authenticated ? 'Authenticated' : 'Sign in'}</h1>`);
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    origin = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}`;
});

afterAll(async () => {
    await service.shutdown();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    rmSync(directory, { recursive: true, force: true });
});

it('uses an externally imported cookie in the already-open page on the next navigation', async () => {
    replaceJar('old-session');
    const before = await service.dispatch('already-open', { op: 'navigate', url: origin });
    expect(before.state?.title).toBe('Sign in');
    const viewer = () => { };
    const detach = await service.attachViewer('already-open', viewer, () => { });
    replaceJar('fresh-import');
    try {
        const after = await service.dispatchForViewer('already-open', viewer, { op: 'reload' });
        expect(after.state?.title).toBe('Authenticated');
        expect(service.snapshot().find((tab) => tab.tabId === 'already-open')?.running).toBe(true);
    } finally { detach(); }
});

it('refreshes imports before agent operations without reopening its context', async () => {
    replaceJar('old-session');
    service.setBindings([{ sessionId: 'synthetic-agent', tabId: 'agent-cookie-tab' }]);
    await service.dispatchForSession('synthetic-agent', { op: 'navigate', url: origin });
    replaceJar('fresh-import');
    const read = await service.dispatchForSession('synthetic-agent', { op: 'evaluate', fn: `async () => {
        const response = await fetch('/private'); return (await response.text()).includes('Authenticated');
    }` });
    expect(read.value).toBe('true');
});

it('cannot overwrite an imported refreshed cookie when a stale context saves/closes', async () => {
    replaceJar('old-session');
    await service.dispatch('stale-writer', { op: 'navigate', url: origin });
    replaceJar('fresh-import');
    await service.closeTabBrowser('stale-writer');
    const disk = JSON.parse(readFileSync(jarPath, 'utf8')) as ContextState;
    expect(disk.cookies.find((cookie) => cookie.name === 'synthetic-session')?.value).toBe('fresh-import');
    expect(statSync(jarPath).mode & 0o777).toBe(0o600);
    const fresh = await service.dispatch('persisted-import', { op: 'navigate', url: origin });
    expect(fresh.state?.title).toBe('Authenticated');
});

it('preserves locally rotated sessions when the shared jar has not changed', async () => {
    replaceJar('fresh-import');
    await service.dispatch('local-rotation', { op: 'navigate', url: origin });
    await service.dispatch('local-rotation', { op: 'evaluate', fn: `() => {
        document.cookie = 'synthetic-session=locally-rotated; path=/';
    }` });
    const beforeSave = await service.dispatch('local-rotation', { op: 'evaluate', fn: `() => document.cookie.includes('locally-rotated')` });
    expect(beforeSave.value).toBe('true');
    await service.closeTabBrowser('local-rotation');
    const disk = JSON.parse(readFileSync(jarPath, 'utf8')) as ContextState;
    expect(disk.cookies.find((cookie) => cookie.name === 'synthetic-session')?.value).toBe('locally-rotated');
});

it('does not silently undo a local logout on the next operation or restore it on save', async () => {
    replaceJar('fresh-import');
    await service.dispatch('local-logout', { op: 'navigate', url: origin });
    await service.dispatch('local-logout', { op: 'evaluate', fn: `() => {
        document.cookie = 'synthetic-session=; Max-Age=0; path=/';
    }` });
    const next = await service.dispatch('local-logout', { op: 'reload' });
    expect(next.state?.title).toBe('Sign in');
    await service.closeTabBrowser('local-logout');
    const disk = JSON.parse(readFileSync(jarPath, 'utf8')) as ContextState;
    expect(disk.cookies.some((cookie) => cookie.name === 'synthetic-session')).toBe(false);
});

it('shares a manual login from a live human tab with the very next agent operation', async () => {
    replaceJar('old-session');
    await service.dispatch('human-login-source', { op: 'navigate', url: origin });
    await service.dispatch('waiting-agent', { op: 'navigate', url: origin });
    service.setBindings([{ sessionId: 'waiting-agent-session', tabId: 'waiting-agent' }]);
    await service.dispatch('human-login-source', { op: 'evaluate', fn: `() => {
        document.cookie = 'synthetic-session=fresh-import; path=/';
    }` });
    const agent = await service.dispatchForSession('waiting-agent-session', { op: 'evaluate', fn: `async () => {
        return (await (await fetch('/private')).text()).includes('Authenticated');
    }` });
    expect(agent.value).toBe('true');
    expect(service.snapshot().find((tab) => tab.tabId === 'human-login-source')?.running).toBe(true);
});

it('leaves the jar inode untouched when snapshots contain no cookie changes', async () => {
    const before = statSync(jarPath, { bigint: true });
    await service.dispatch('waiting-agent', { op: 'evaluate', fn: '() => true' });
    await service.dispatch('human-login-source', { op: 'evaluate', fn: '() => true' });
    const after = statSync(jarPath, { bigint: true });
    expect(after.ino).toBe(before.ino);
    expect(after.mtimeNs).toBe(before.mtimeNs);
});

it('serializes external importer merges with daemon saves without losing newly created cookies', async () => {
    replaceJar('fresh-import');
    await service.dispatch('concurrent-human', { op: 'navigate', url: origin });
    await service.dispatch('concurrent-human', { op: 'evaluate', fn: `() => {
        document.cookie='new-local-cookie=synthetic-local; path=/';
    }` });
    const script = `import { writeMergedState } from './src/commands/browserImportCookies.ts';
        const target = process.argv[1]; const name = process.argv[2];
        await writeMergedState(target, [{name, value:'synthetic-import',domain:'127.0.0.1',path:'/',expires:-1,httpOnly:false,secure:false,sameSite:'Lax'}]);`;
    const run = promisify(execFile);
    const imports = Array.from({ length: 3 }, (_, index) => run(process.execPath,
        ['--import', 'tsx', '--input-type=module', '-e', script, jarPath, `external-cookie-${index}`],
        { cwd: process.cwd(), env: loginImportEnvironment(process.env, join(directory, 'worker-home')), maxBuffer: 64 * 1024 }));
    await Promise.all([...imports, service.closeTabBrowser('concurrent-human')]);
    const disk = JSON.parse(readFileSync(jarPath, 'utf8')) as ContextState;
    const names = disk.cookies.map((cookie) => cookie.name);
    expect(names).toContain('new-local-cookie');
    for (let index = 0; index < 3; index++) expect(names).toContain(`external-cookie-${index}`);
});
