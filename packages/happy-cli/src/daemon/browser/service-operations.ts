import { BROWSER_ACTION_SNAPSHOT_MAX_BYTES, BROWSER_SNAPSHOT_MAX_BYTES, BROWSER_EVALUATE_MAX_BYTES, BROWSER_URL_MAX_CHARS, BROWSER_TYPE_MAX_CHARS, fitBrowserViewport, type BrowserOp, type BrowserOpResult, type BrowserPageState } from '@slopus/happy-wire';
import type { TabBrowser } from './service-types';
import { capBytes, errMessage, isAllowedUrl, resolveNavigationTarget } from './service-utils';
import { scheduleScreencastRestart, stopScreencast } from './service-viewers';
import { pasteOnPage } from './service-paste';

const WAIT_FOR_DEFAULT_TIMEOUT_MS = 10_000;

export async function runOp(tab: TabBrowser, op: BrowserOp): Promise<BrowserOpResult> {
    const page = tab.page;
    try {
        switch (op.op) {
            case 'paste':
                return tab.input.run(() => pasteOnPage(tab.page, op.content));
            case 'open': {
                if (op.url) return runOp(tab, { op: 'navigate', url: op.url });
                return actionResult(tab);
            }
            case 'navigate': {
                if (op.url.length > BROWSER_URL_MAX_CHARS) {
                    return { ok: false, error: `url exceeds ${BROWSER_URL_MAX_CHARS} chars` };
                }
                const { url } = resolveNavigationTarget(op.url, op.searchUrl);
                if (!isAllowedUrl(url)) {
                    return { ok: false, error: 'only http:// and https:// URLs can be opened' };
                }
                await page.goto(url, { waitUntil: 'domcontentloaded' });

                return actionResult(tab);
            }
            case 'back':
                await page.goBack({ waitUntil: 'domcontentloaded' });
                return actionResult(tab);
            case 'forward':
                await page.goForward({ waitUntil: 'domcontentloaded' });
                return actionResult(tab);
            case 'reload':
                await page.reload({ waitUntil: 'domcontentloaded' });
                return actionResult(tab);
            case 'snapshot': {
                const snap = await ariaSnapshot(tab, BROWSER_SNAPSHOT_MAX_BYTES);
                return { ok: true, state: await pageState(tab), snapshot: snap.text, snapshotTruncated: snap.truncated };
            }
            case 'click': {
                const loc = page.locator(`aria-ref=${op.ref}`);
                if (op.doubleClick) await loc.dblclick({ button: op.button ?? 'left' });
                else await loc.click({ button: op.button ?? 'left' });
                return actionResult(tab);
            }
            case 'type': {
                if (op.text.length > BROWSER_TYPE_MAX_CHARS) {
                    return { ok: false, error: `text exceeds ${BROWSER_TYPE_MAX_CHARS} chars` };
                }
                const loc = page.locator(`aria-ref=${op.ref}`);
                if (op.slowly) {
                    await loc.click();
                    await loc.pressSequentially(op.text, { delay: 40 });
                } else {
                    await loc.fill(op.text);
                }
                if (op.submit) await loc.press('Enter');
                return actionResult(tab);
            }
            case 'pressKey':
                await page.keyboard.press(op.key);
                return actionResult(tab);
            case 'screenshot': {
                const buf = await page.screenshot({ type: 'jpeg', quality: 80 });
                return { ok: true, state: await pageState(tab), screenshotBase64: buf.toString('base64') };
            }
            case 'waitFor': {
                if (op.timeSeconds) {
                    await new Promise((r) => setTimeout(r, Math.min(op.timeSeconds!, 30) * 1000));
                }
                if (op.text) {
                    await page.getByText(op.text).first().waitFor({ state: 'visible', timeout: WAIT_FOR_DEFAULT_TIMEOUT_MS });
                }
                if (op.textGone) {
                    await page.getByText(op.textGone).first().waitFor({ state: 'hidden', timeout: WAIT_FOR_DEFAULT_TIMEOUT_MS });
                }
                return actionResult(tab);
            }
            case 'evaluate': {
                const raw = await page.evaluate(`(${op.fn})()`);
                const serialized = JSON.stringify(raw === undefined ? null : raw);
                const capped = capBytes(serialized, BROWSER_EVALUATE_MAX_BYTES);
                return { ok: true, state: await pageState(tab), value: capped.text };
            }
            case 'status':
                return { ok: true, state: await pageState(tab) };
            case 'claimViewport':
            case 'resize': {
                const { width, height } = fitBrowserViewport(op.width, op.height);
                tab.viewport = { width, height };
                const current = page.viewportSize();
                if (current?.width === width && current.height === height) {
                    tab.viewport = current;
                    return { ok: true, state: await pageState(tab) };
                }
                await stopScreencast(tab);
                await page.setViewportSize({ width, height });
                tab.latestFrame = null;
                if (tab.viewers.size > 0) {
                    scheduleScreencastRestart(tab);
                }
                return { ok: true, state: await pageState(tab) };
            }
        }
    } catch (error) {
        return { ok: false, state: await pageState(tab).catch(() => undefined), error: errMessage(error) };
    }
}

async function actionResult(tab: TabBrowser): Promise<BrowserOpResult> {
    const snap = await ariaSnapshot(tab, BROWSER_ACTION_SNAPSHOT_MAX_BYTES).catch(() => null);
    return {
        ok: true,
        state: await pageState(tab),
        ...(snap ? { snapshot: snap.text, snapshotTruncated: snap.truncated } : {}),
    };
}

async function ariaSnapshot(tab: TabBrowser, maxBytes: number): Promise<{ text: string; truncated: boolean }> {
    const raw = await tab.page.locator('body').ariaSnapshot({ mode: 'ai' });
    return capBytes(raw, maxBytes);
}

export async function pageState(tab: TabBrowser): Promise<BrowserPageState> {
    const page = tab.page;
    let title = '';
    try { title = await page.title(); } catch {  }
    let canGoBack = false;
    let canGoForward = false;
    try {
        const cdp = await controlSession(tab);
        const history = await cdp.send('Page.getNavigationHistory');
        canGoBack = history.currentIndex > 0;
        canGoForward = history.currentIndex < history.entries.length - 1;
    } catch {  }
    return { url: page.url(), title, loading: tab.loading, canGoBack, canGoForward,
        viewportWidth: tab.viewport.width, viewportHeight: tab.viewport.height };
}

async function controlSession(tab: TabBrowser): Promise<NonNullable<TabBrowser['controlCdp']>> {
    if (tab.controlPage === tab.page && tab.controlCdp) return tab.controlCdp;
    if (tab.controlPage === tab.page && tab.controlStarting) return tab.controlStarting;
    const page = tab.page;
    const previous = tab.controlCdp;
    tab.controlCdp = null;
    tab.controlPage = page;
    void previous?.detach().catch(() => { });
    const starting = tab.context.newCDPSession(page).then(async (cdp) => {
        if (tab.page !== page) {
            await cdp.detach().catch(() => { });
            throw new Error('page replaced');
        }
        tab.controlCdp = cdp;
        return cdp;
    });
    tab.controlStarting = starting;
    try { return await starting; }
    finally { if (tab.controlStarting === starting) tab.controlStarting = null; }
}
