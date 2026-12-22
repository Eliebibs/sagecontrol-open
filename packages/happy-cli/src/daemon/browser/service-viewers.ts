import { BROWSER_SCREENCAST_JPEG_QUALITY, BROWSER_SETTLED_JPEG_QUALITY, BROWSER_DEVICE_SCALE } from '@slopus/happy-wire';
import type { Page } from 'playwright-core';
import { logger } from '@/ui/logger';
import type { TabBrowser, ScreencastFrame } from './service-types';
import { jpegSize } from './frame-size';
import { SettledFrameCapture } from './settled-frame';

const SCREENCAST_RESTART_DEBOUNCE_MS = 150;
const INVALID_SURFACE_REPAIR_INTERVAL_MS = 500;
const settledCaptures = new WeakMap<TabBrowser, SettledFrameCapture>();

export function scheduleScreencastRestart(tab: TabBrowser): void {
    if (tab.screencastRestartTimer) clearTimeout(tab.screencastRestartTimer);
    tab.screencastRestartTimer = setTimeout(() => {
        tab.screencastRestartTimer = null;
        void restartScreencast(tab);
    }, SCREENCAST_RESTART_DEBOUNCE_MS);
    tab.screencastRestartTimer.unref?.();
}

export async function restartScreencast(tab: TabBrowser): Promise<void> {
    await stopScreencast(tab);
    await startScreencast(tab);
}

export async function startScreencast(tab: TabBrowser): Promise<void> {
    if (tab.streamStarting) return tab.streamStarting;
    if (tab.screencastRunning || tab.viewers.size === 0 || tab.page.isClosed()) return;
    const generation = ++tab.streamGeneration;
    const page = tab.page;
    const viewport = { ...tab.viewport };
    const current = () => tab.streamGeneration === generation && tab.page === page
        && tab.viewers.size > 0 && !page.isClosed()
        && tab.viewport.width === viewport.width && tab.viewport.height === viewport.height;
    const starting = (async () => {
        let session: TabBrowser['cdp'] = null;
        try {
            await applyViewport(tab, page);
            if (!current()) return;
            session = await tab.context.newCDPSession(page);
            if (!current()) { await session.detach().catch(() => { }); return; }
            const cdp = session;
            tab.cdp = cdp;
            tab.screencastRunning = true;
            await cdp.send('Emulation.setVisibleSize', viewport);
            if (!current()) { await cdp.detach().catch(() => { }); return; }
            let repairInFlight = false;
            let lastRepairAt = 0;
            const repairSurface = () => {
                if (!current() || repairInFlight || Date.now() - lastRepairAt < INVALID_SURFACE_REPAIR_INTERVAL_MS) return;
                repairInFlight = true;
                lastRepairAt = Date.now();
                void cdp.send('Emulation.setVisibleSize', viewport).catch(() => { })
                    .finally(() => { repairInFlight = false; });
            };
            const valid = (data: Buffer): boolean => {
                if (!current()) return false;
                const pixels = jpegSize(data);
                if (pixels?.width !== viewport.width * BROWSER_DEVICE_SCALE
                    || pixels.height !== viewport.height * BROWSER_DEVICE_SCALE) { repairSurface(); return false; }
                return true;
            };
            const deliver = (data: Buffer) => {
                if (!valid(data)) return;
                const frame: ScreencastFrame = { data, ...viewport };
                tab.latestFrame = frame;
                for (const viewer of tab.viewers) viewer(frame);
            };
            const capture = async (quality: number) => {
                const result = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality, fromSurface: true, captureBeyondViewport: false });
                return Buffer.from(result.data, 'base64');
            };
            const settled = new SettledFrameCapture({ current, deliver, capture: () => capture(BROWSER_SETTLED_JPEG_QUALITY) });
            settledCaptures.set(tab, settled);
            cdp.on('Page.screencastFrame', (event: {
                data: string; sessionId: number;
                metadata: { deviceWidth: number; deviceHeight: number };
            }) => {
                void cdp.send('Page.screencastFrameAck', { sessionId: event.sessionId }).catch(() => { });
                const data = Buffer.from(event.data, 'base64');
                if (valid(data)) settled.stream(data);
            });
            await cdp.send('Page.startScreencast', {
                format: 'jpeg', quality: BROWSER_SCREENCAST_JPEG_QUALITY,
                maxWidth: viewport.width * BROWSER_DEVICE_SCALE,
                maxHeight: viewport.height * BROWSER_DEVICE_SCALE,
                everyNthFrame: 1,
            });
            if (current() && !tab.latestFrame) {
                const initial = await capture(BROWSER_SCREENCAST_JPEG_QUALITY);
                if (!tab.latestFrame && valid(initial)) settled.stream(initial);
            }
            if (!current()) await cdp.detach().catch(() => { });
        } catch (error) {
            if (session) await session.detach().catch(() => { });
            if (tab.streamGeneration === generation) {
                settledCaptures.get(tab)?.dispose();
                settledCaptures.delete(tab);
                tab.cdp = null;
                tab.screencastRunning = false;
            }
            logger.debug('[BROWSER] screencast start failed', error);
        }
    })();
    tab.streamStarting = starting;
    try { await starting; }
    finally { if (tab.streamStarting === starting) tab.streamStarting = null; }
}

export async function stopScreencast(tab: TabBrowser): Promise<void> {
    settledCaptures.get(tab)?.dispose();
    settledCaptures.delete(tab);
    if (tab.screencastRestartTimer) clearTimeout(tab.screencastRestartTimer);
    tab.screencastRestartTimer = null;
    tab.streamGeneration += 1;
    tab.streamStarting = null;
    tab.screencastRunning = false;
    const cdp = tab.cdp;
    tab.cdp = null;
    if (cdp) {
        await cdp.send('Page.stopScreencast').catch(() => { });
        await cdp.detach().catch(() => { });
    }
}

export async function applyViewport(tab: TabBrowser, page: Page): Promise<void> {
    try {
        const current = page.viewportSize();
        if (current?.width === tab.viewport.width && current.height === tab.viewport.height) return;
        await page.setViewportSize({ ...tab.viewport });
    } catch {  }
}
