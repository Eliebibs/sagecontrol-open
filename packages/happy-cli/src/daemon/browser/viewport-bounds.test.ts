import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BROWSER_VIEWPORT_MAX_AREA, fitBrowserViewport } from '@slopus/happy-wire';
import { BrowserService, type ScreencastFrame } from './service';
import { jpegSize } from './frame-size';

describe('viewport fit budget', () => {
    it.each([[1744, 2080], [2080, 1744], [400, 180], [902, 638], [2560, 1600], [1600, 2560], [64, 64]])(
        'preserves exact in-budget %ix%i panes', (width, height) => {
            expect(fitBrowserViewport(width, height)).toEqual({ width, height });
        },
    );
    it.each([[2560, 2560], [4000, 3000], [3000, 4000], [10000, 1000], [1000, 10000]])(
        'proportionally fits oversized %ix%i panes without exceeding axis or area budget', (width, height) => {
            const fitted = fitBrowserViewport(width, height);
            expect(fitted.width).toBeLessThanOrEqual(2560);
            expect(fitted.height).toBeLessThanOrEqual(2560);
            expect(fitted.width * fitted.height).toBeLessThanOrEqual(BROWSER_VIEWPORT_MAX_AREA);
            expect(Math.abs(fitted.width / width - fitted.height / height)).toBeLessThanOrEqual(1 / Math.min(width, height));
        },
    );
    it('rounds pane fractions once and keeps unusably small/extreme dimensions safe', () => {
        expect(fitBrowserViewport(901.7, 638.3)).toEqual({ width: 902, height: 638 });
        expect(fitBrowserViewport(20, 30)).toEqual({ width: 64, height: 64 });
        expect(fitBrowserViewport(Number.MAX_VALUE, 64)).toEqual({ width: 2560, height: 64 });
        expect(() => fitBrowserViewport(NaN, 600)).toThrow('finite');
        expect(() => fitBrowserViewport(400, Infinity)).toThrow('finite');
    });
});

describe('real portrait and short-pane edges', () => {
    let directory: string;
    let service: BrowserService;
    beforeAll(() => {
        directory = mkdtempSync(join(tmpdir(), 'sage-viewport-edges-'));
        service = new BrowserService(directory, () => { });
    });
    afterAll(async () => {
        await service.shutdown();
        rmSync(directory, { recursive: true, force: true });
    });

    it.each([[1744, 2080], [400, 180], [902, 638]])('captures exact 2x %ix%i edges and clicks all corners', async (width, height) => {
        const tabId = `edges-${width}-${height}`;
        const setup = await service.dispatch(tabId, { op: 'evaluate', fn: `() => {
            document.body.style.cssText='margin:0;background:white'; window.edgeClicks=[];
            for(const [id,position] of [['tl','top:0;left:0'],['tr','top:0;right:0'],['bl','bottom:0;left:0'],['br','bottom:0;right:0']]) {
                const button=document.createElement('button'); button.id=id; button.textContent=id;
                button.style.cssText='position:fixed;width:24px;height:24px;padding:0;border:0;background:black;color:white;'+position;
                button.onclick=()=>window.edgeClicks.push(id); document.body.append(button);
            }
        }` });
        expect(setup.ok).toBe(true);
        const frames: ScreencastFrame[] = [];
        const viewer = (frame: ScreencastFrame) => { if(frame.width===width && frame.height===height) frames.push(frame); };
        const detach = await service.attachViewer(tabId, viewer, () => { });
        try {
            if (width === 902) await service.dispatchForViewer(tabId, viewer, { op: 'resize', width: 900, height: 640 });
            const resized = await service.dispatchForViewer(tabId, viewer, { op: 'claimViewport', width, height });
            expect(resized.state?.viewportWidth).toBe(width);
            expect(resized.state?.viewportHeight).toBe(height);
            const deadline = Date.now() + 10_000;
            while (!frames.length && Date.now() < deadline) await new Promise((resolve) => setTimeout(resolve, 25));
            expect(frames.length).toBeGreaterThan(0);
            for (const frame of frames) expect(jpegSize(frame.data)).toEqual({ width: width * 2, height: height * 2 });
            for (const [x, y] of [[1, 1], [width - 1, 1], [1, height - 1], [width - 1, height - 1]]) {
                await service.dispatchInput(tabId, { kind: 'mouse', type: 'mousePressed', x, y, button: 'left', clickCount: 1 }, viewer);
                await service.dispatchInput(tabId, { kind: 'mouse', type: 'mouseReleased', x, y, button: 'left', clickCount: 1 }, viewer);
            }
            const clicked = await service.dispatch(tabId, { op: 'evaluate', fn: '() => window.edgeClicks' });
            expect(JSON.parse(clicked.value!)).toEqual(['tl', 'tr', 'bl', 'br']);
        } finally { detach(); }
    });
});
