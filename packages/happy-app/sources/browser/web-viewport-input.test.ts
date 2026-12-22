import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { build } from 'esbuild';
import { chromium, type Browser, type Page } from 'playwright-core';
import { fileURLToPath } from 'node:url';

let browser: Browser;
let page: Page;
let source: string;
beforeAll(async () => {
    const bundle = await build({
        entryPoints: [fileURLToPath(new URL('./web-viewport-input.ts', import.meta.url))],
        bundle: true, write: false, format: 'iife', globalName: 'browserInput', platform: 'browser',
    });
    source = bundle.outputFiles[0].text;
    browser = await chromium.launch({ channel: 'chrome', headless: true });
    page = await browser.newPage({ viewport: { width: 800, height: 700 } });
});
afterAll(async () => { await browser?.close(); });
beforeEach(async () => {
    await page.goto('about:blank');
    await page.setContent('<canvas style="position:absolute;left:100px;top:100px;width:400px;height:400px"></canvas>');
    await page.addScriptTag({ content: source });
    await page.evaluate(`(() => {
        window.inputs=[];
        window.unbind=browserInput.bindWebViewportInput(document.querySelector('canvas'), {
            frameSize:()=>({width:800,height:800}), send:event=>window.inputs.push(event),
            copy:()=>{}, paste:()=>{}, error:()=>{}
        });
    })()`);
});

const inputs = () => page.evaluate('window.inputs') as Promise<Array<{ kind: string; type?: string; x?: number; y?: number }>>;
const rendered = () => page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));

it('keeps a captured drag and release on the extreme edge after leaving the pane', async () => {
    await page.mouse.move(300, 300);
    await page.mouse.down();
    await page.mouse.move(650, 650);
    await page.mouse.up();
    const events = (await inputs()).filter((event) => event.kind === 'mouse');
    expect(events).toContainEqual(expect.objectContaining({ type: 'mouseMoved', x: 799, y: 799 }));
    expect(events.at(-1)).toEqual(expect.objectContaining({ type: 'mouseReleased', x: 799, y: 799 }));
});

it('delivers the last hover sample of a burst instead of dropping the final aimed position', async () => {
    await page.evaluate(() => {
        const canvas = document.querySelector('canvas')!;
        for (const x of [150, 180, 230]) canvas.dispatchEvent(new PointerEvent('pointermove', {
            clientX: x, clientY: 200, pointerType: 'mouse', pointerId: 1, isPrimary: true,
        }));
    });
    await rendered();
    expect((await inputs()).filter((event) => event.type === 'mouseMoved'))
        .toEqual([expect.objectContaining({ x: 260, y: 200 })]);
});

it('ignores a fresh letterbox click while allowing a captured gesture to finish there', async () => {
    await page.evaluate(`(() => {
        window.unbind(); window.inputs=[];
        window.unbind=browserInput.bindWebViewportInput(document.querySelector('canvas'), {
            frameSize:()=>({width:800,height:400}), send:event=>window.inputs.push(event),
            copy:()=>{}, paste:()=>{}, error:()=>{}
        });
    })()`);
    await page.mouse.click(200, 120);
    expect((await inputs()).some((event) => event.type === 'mousePressed')).toBe(false);
    await page.mouse.move(300, 300);
    await page.mouse.down();
    await page.mouse.move(300, 120);
    await page.mouse.up();
    expect((await inputs()).at(-1)).toEqual(expect.objectContaining({ type: 'mouseReleased', x: 400, y: 0 }));
});

it('cancels deferred hover work on teardown', async () => {
    await page.evaluate(`(() => {
        document.querySelector('canvas').dispatchEvent(new PointerEvent('pointermove', {
            clientX:230,clientY:200,pointerType:'mouse',pointerId:1,isPrimary:true
        }));
        window.unbind();
    })()`);
    await rendered();
    expect(await inputs()).toEqual([{ kind: 'reset' }]);
});
