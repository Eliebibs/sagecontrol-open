import { mkdirSync, readFileSync, existsSync, rmSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { type Browser, type Page } from 'playwright-core';
import {
    BROWSER_VIEWPORT,
    BROWSER_DEVICE_SCALE,
    type BrowserOp,
    type BrowserOpResult,
    type BrowserPageState,
    type BrowserTabState,
    type BrowserInputEvent,
} from '@slopus/happy-wire';
import { logger } from '@/ui/logger';
import { wirePage } from './service-pages';
import { adoptLegacyPerTabLogins, tightenExistingProfilePermissions } from './service-storage';
import { launchBrowser } from './service-engine';
import { BrowserInputQueue } from './service-input';
import { SharedCookieJar } from './shared-cookie-jar';
import type { TabBrowser, ScreencastFrame } from './service-types';
import { pageState, runOp } from './service-operations';
import { startScreencast, stopScreencast, restartScreencast, applyViewport } from './service-viewers';
import { writeOwnerOnly, errMessage, SEARCH_CONSENT_COOKIES } from './service-utils';
export { resolveNavigationTarget } from './service-utils';
export type { ScreencastFrame } from './service-types';

const CONTEXT_IDLE_CLOSE_MS = 30 * 60 * 1000;

const SEED_STORAGE_STATE_FILE = 'seed-storage-state.json';

const SHARED_STORAGE_STATE_FILE = 'storage-state.json';

const STORAGE_STATE_SAVE_INTERVAL_MS = 60 * 1000;

const OP_TIMEOUT_MS = 15_000;
const NAVIGATION_TIMEOUT_MS = 30_000;

interface PersistedBindings {
    bindings: { sessionId: string; tabId: string }[];
}

function sanitizeTabId(tabId: string): string | null {
    return /^[A-Za-z0-9:_-]{1,128}$/.test(tabId) ? tabId : null;
}

export class BrowserService {
    private browser: Browser | null = null;
    private launching: Promise<Browser> | null = null;
    private userAgentCache: string | undefined = undefined;
    private tabs = new Map<string, TabBrowser>();
    private openingTabs = new Map<string, Promise<TabBrowser>>();
    private sessionToTab = new Map<string, string>();
    private summonSeqs = new Map<string, number>();
    private idleTimer: NodeJS.Timeout | null = null;
    private shuttingDown = false;
    private readonly sharedCookies: SharedCookieJar;

    constructor(
        private readonly dataDir: string,
        private readonly publish: (browsers: BrowserTabState[]) => void,
    ) {
        mkdirSync(this.dataDir, { recursive: true, mode: 0o700 });
        try { chmodSync(this.dataDir, 0o700); } catch {  }
        tightenExistingProfilePermissions(this.dataDir);
        adoptLegacyPerTabLogins(this.dataDir, this.storageStatePath());
        this.sharedCookies = new SharedCookieJar(this.storageStatePath());
        this.loadBindings();
        this.idleTimer = setInterval(() => this.closeIdleContexts(), 60_000);
        this.idleTimer.unref?.();
    }

    setBindings(bindings: { sessionId: string; tabId: string }[]): { ok: boolean; error?: string } {
        const next = new Map<string, string>();
        for (const b of bindings) {
            if (!sanitizeTabId(b.tabId) || !b.sessionId) {
                return { ok: false, error: `invalid binding: ${JSON.stringify(b)}` };
            }
            next.set(b.sessionId, b.tabId);
        }
        this.sessionToTab = next;
        try {
            writeOwnerOnly(
                join(this.dataDir, 'bindings.json'),
                JSON.stringify({ bindings } satisfies PersistedBindings),
            );
        } catch (error) {
            logger.debug('[BROWSER] failed to persist bindings', error);
        }
        return { ok: true };
    }

    private loadBindings(): void {
        try {
            const file = join(this.dataDir, 'bindings.json');
            if (!existsSync(file)) return;
            const parsed = JSON.parse(readFileSync(file, 'utf-8')) as PersistedBindings;
            for (const b of parsed.bindings ?? []) {
                if (typeof b?.sessionId === 'string' && typeof b?.tabId === 'string' && sanitizeTabId(b.tabId)) {
                    this.sessionToTab.set(b.sessionId, b.tabId);
                }
            }
        } catch (error) {
            logger.debug('[BROWSER] failed to load bindings', error);
        }
    }

    tabForSession(sessionId: string): string {
        return this.sessionToTab.get(sessionId) ?? `session:${sessionId}`;
    }

    private async ensureBrowser(): Promise<Browser> {
        if (this.browser?.isConnected()) return this.browser;
        if (this.launching) return this.launching;
        this.launching = (async () => {
            const browser = await launchBrowser();
            browser.on('disconnected', () => {
                logger.debug('[BROWSER] Chromium disconnected');
                if (this.browser === browser) this.browser = null;
                for (const tab of this.tabs.values()) this.teardownTab(tab);
                this.tabs.clear();
                this.publishState();
            });
            this.browser = browser;
            return browser;
        })();
        try {
            return await this.launching;
        } finally {
            this.launching = null;
        }
    }

    private async realisticUserAgent(browser: Browser): Promise<string | undefined> {
        if (this.userAgentCache !== undefined) return this.userAgentCache || undefined;
        try {
            const probe = await browser.newContext();
            const page = await probe.newPage();
            const ua = await page.evaluate<string>('navigator.userAgent');
            await probe.close();
            const cleaned = ua.replace('HeadlessChrome/', 'Chrome/');
            this.userAgentCache = cleaned === ua ? '' : cleaned;
            return this.userAgentCache || undefined;
        } catch {
            this.userAgentCache = '';
            return undefined;
        }
    }

    private profileDir(tabId: string): string {
        return join(this.dataDir, tabId.replace(/:/g, '_'));
    }

    private storageStatePath(): string {
        return join(this.dataDir, SHARED_STORAGE_STATE_FILE);
    }

    private async ensureTab(tabId: string): Promise<TabBrowser> {
        const existing = this.tabs.get(tabId);
        if (existing && !existing.page.isClosed()) {
            existing.lastUsedAt = Date.now();
            return existing;
        }
        if (existing) this.teardownTab(existing);
        const opening = this.openingTabs.get(tabId);
        if (opening) return opening;
        const creating = this.createTab(tabId);
        this.openingTabs.set(tabId, creating);
        try { return await creating; }
        finally { if (this.openingTabs.get(tabId) === creating) this.openingTabs.delete(tabId); }
    }

    private async createTab(tabId: string): Promise<TabBrowser> {
        const browser = await this.ensureBrowser();
        mkdirSync(this.profileDir(tabId), { recursive: true, mode: 0o700 });
        const statePath = this.storageStatePath();
        const seedPath = join(this.dataDir, SEED_STORAGE_STATE_FILE);
        const sharedState = this.sharedCookies.read();
        const initialState = existsSync(statePath) ? sharedState
            : existsSync(seedPath) ? seedPath
                : undefined;
        if (initialState === seedPath) {
            logger.debug(`[BROWSER] seeding new context for ${tabId} from ${SEED_STORAGE_STATE_FILE}`);
        }
        const context = await browser.newContext({
            viewport: { ...BROWSER_VIEWPORT },
            storageState: initialState,
            deviceScaleFactor: BROWSER_DEVICE_SCALE,
            userAgent: await this.realisticUserAgent(browser),
        });
        await context.addCookies(SEARCH_CONSENT_COOKIES).catch(() => { });
        context.setDefaultTimeout(OP_TIMEOUT_MS);
        context.setDefaultNavigationTimeout(NAVIGATION_TIMEOUT_MS);
        const page = await context.newPage();
        await this.sharedCookies.register(context, sharedState);

        const tab: TabBrowser = {
            tabId,
            context,
            page,
            cdp: null,
            controlCdp: null,
            controlPage: null,
            controlStarting: null,
            input: new BrowserInputQueue(() => tab.page),
            inputOwner: null,
            loading: false,
            latestFrame: null,
            streamGeneration: 0,
            streamStarting: null,
            viewers: new Set(),
            viewportOwner: null,
            viewerSizes: new Map(),
            stateListeners: new Set(),
            screencastRunning: false,
            screencastRestartTimer: null,
            viewport: { ...BROWSER_VIEWPORT },
            lastUsedAt: Date.now(),
            saveTimer: null,
            opChain: Promise.resolve(),
        };
        this.tabs.set(tabId, tab);

        context.on('page', (newPage) => {
            if (newPage === tab.page) return;
            const old = tab.page;
            tab.page = newPage;
            tab.loading = false;
            tab.latestFrame = null;
            wirePage(tab, newPage, () => this.notifyPageState(tab), () => !this.shuttingDown && this.tabs.has(tab.tabId));
            void applyViewport(tab, newPage);
            void old.close().catch(() => { });
            void restartScreencast(tab);
            this.notifyPageState(tab);
        });

        wirePage(tab, page, () => this.notifyPageState(tab), () => !this.shuttingDown && this.tabs.has(tab.tabId));

        tab.saveTimer = setInterval(() => void this.saveStorageState(tab), STORAGE_STATE_SAVE_INTERVAL_MS);
        tab.saveTimer.unref?.();

        this.publishState();
        return tab;
    }

    private notifyPageState(tab: TabBrowser): void {
        void pageState(tab).then((state) => {
            for (const listener of tab.stateListeners) listener(state);
        }).catch(() => { });
        this.publishStateDebounced();
    }

    private publishTimer: NodeJS.Timeout | null = null;
    private publishStateDebounced(): void {
        if (this.publishTimer) return;
        this.publishTimer = setTimeout(() => {
            this.publishTimer = null;
            this.publishState();
        }, 1000);
        this.publishTimer.unref?.();
    }

    snapshot(): BrowserTabState[] {
        const out: BrowserTabState[] = [];
        for (const tab of this.tabs.values()) {
            out.push({
                tabId: tab.tabId,
                url: tab.page.isClosed() ? '' : tab.page.url(),
                title: '',
                running: true,
                summonSeq: this.summonSeqs.get(tab.tabId) ?? 0,
                updatedAt: tab.lastUsedAt,
            });
        }
        for (const [tabId, seq] of this.summonSeqs) {
            if (!this.tabs.has(tabId)) {
                out.push({ tabId, url: '', title: '', running: false, summonSeq: seq, updatedAt: Date.now() });
            }
        }
        return out;
    }

    private publishState(): void {
        try {
            this.publish(this.snapshot());
        } catch (error) {
            logger.debug('[BROWSER] publish failed', error);
        }
    }

    private async saveStorageState(tab: TabBrowser): Promise<void> {
        try {
            if (tab.page.isClosed()) return;
            await this.sharedCookies.save(tab.context);
        } catch {  }
    }

    private teardownTab(tab: TabBrowser): void {
        if (tab.saveTimer) { clearInterval(tab.saveTimer); tab.saveTimer = null; }
        if (tab.screencastRestartTimer) { clearTimeout(tab.screencastRestartTimer); tab.screencastRestartTimer = null; }
        tab.viewers.clear();
        tab.viewerSizes.clear();
        tab.viewportOwner = null;
        tab.latestFrame = null;
        void stopScreencast(tab);
        void tab.controlCdp?.detach().catch(() => { });
        tab.stateListeners.clear();
        this.tabs.delete(tab.tabId);
    }

    private async closeTab(tab: TabBrowser): Promise<void> {
        await this.saveStorageState(tab);
        this.teardownTab(tab);
        await tab.context.close().catch(() => { });
        this.publishState();
        if (this.tabs.size === 0 && this.browser?.isConnected()) {
            logger.debug('[BROWSER] no contexts left, closing Chromium');
            const browser = this.browser;
            this.browser = null;
            await browser.close().catch(() => { });
        }
    }

    async closeTabBrowser(tabId: string): Promise<void> {
        const tab = this.tabs.get(tabId);
        if (tab) await this.closeTab(tab);
    }

    private closeIdleContexts(): void {
        const now = Date.now();
        for (const tab of this.tabs.values()) {
            if (tab.viewers.size === 0 && now - tab.lastUsedAt > CONTEXT_IDLE_CLOSE_MS) {
                logger.debug(`[BROWSER] closing idle context for tab ${tab.tabId}`);
                void this.closeTab(tab);
            }
        }
    }

    private async refreshSharedLogins(target: TabBrowser): Promise<void> {
        await Promise.all([...this.tabs.values()].filter((tab) => tab !== target && !tab.page.isClosed())
            .map((tab) => this.sharedCookies.save(tab.context, true).catch(() => {
                if (!tab.page.isClosed()) throw new Error('Could not share current browser logins. Try again.');
            })));
        await this.sharedCookies.refresh(target.context);
    }

    async dispatchForSession(sessionId: string, op: BrowserOp): Promise<BrowserOpResult> {
        const tabId = this.tabForSession(sessionId);
        if (op.op !== 'open') return this.dispatch(tabId, op);

        this.summonSeqs.set(tabId, (this.summonSeqs.get(tabId) ?? 0) + 1);
        const result = await this.dispatch(tabId, op);
        this.publishState();
        return result;
    }

    async dispatch(tabId: string, op: BrowserOp): Promise<BrowserOpResult> {
        if (!sanitizeTabId(tabId)) {
            return { ok: false, error: 'invalid tab id' };
        }
        if (this.shuttingDown) {
            return { ok: false, error: 'browser service is shutting down' };
        }
        try {
            const tab = await this.ensureTab(tabId);
            const execute = async () => {
                if (op.op !== 'status' && op.op !== 'resize' && op.op !== 'claimViewport') await this.refreshSharedLogins(tab);
                return runOp(tab, op);
            };
            const run = tab.opChain.then(execute, execute);
            tab.opChain = run.catch(() => { });
            const result = await run;
            tab.lastUsedAt = Date.now();
            return result;
        } catch (error) {
            return { ok: false, error: errMessage(error) };
        }
    }

    async attachViewer(
        tabId: string,
        onFrame: (frame: ScreencastFrame) => void,
        onState: (state: BrowserPageState) => void,
    ): Promise<() => void> {
        const safeTabId = sanitizeTabId(tabId);
        if (!safeTabId) throw new Error('invalid tab id');
        const tab = await this.ensureTab(safeTabId);
        await this.refreshSharedLogins(tab);
        tab.viewers.add(onFrame);
        tab.viewportOwner ??= onFrame;
        tab.stateListeners.add(onState);
        tab.lastUsedAt = Date.now();
        if (tab.latestFrame) onFrame(tab.latestFrame);
        void startScreencast(tab);
        this.notifyPageState(tab);
        return () => {
            if (!tab.viewers.has(onFrame)) return;
            tab.viewers.delete(onFrame);
            tab.viewerSizes.delete(onFrame);
            if (tab.inputOwner === onFrame) {
                tab.inputOwner = null;
                void tab.input.enqueue({ kind: 'reset' });
            }
            if (tab.viewportOwner === onFrame) {
                tab.viewportOwner = tab.viewers.values().next().value ?? null;
                const size = tab.viewportOwner && tab.viewerSizes.get(tab.viewportOwner);
                if (size) void this.dispatchForViewer(tabId, tab.viewportOwner!, { op: 'resize', ...size });
            }
            tab.stateListeners.delete(onState);
            tab.lastUsedAt = Date.now();
            if (tab.viewers.size === 0) void stopScreencast(tab);
        };
    }

    async dispatchForViewer(
        tabId: string,
        viewer: (frame: ScreencastFrame) => void,
        op: BrowserOp,
    ): Promise<BrowserOpResult> {
        if (op.op === 'paste') {
            const tab = this.tabs.get(tabId);
            if (!tab || !tab.viewers.has(viewer)) return { ok: false, error: 'Browser disconnected. Select the field after reconnecting.' };
            if (tab.inputOwner !== viewer) {
                void tab.input.enqueue({ kind: 'reset' });
                tab.inputOwner = viewer;
            }
            tab.lastUsedAt = Date.now();
            return runOp(tab, op);
        }
        if (op.op === 'resize' || op.op === 'claimViewport') {
            const tab = this.tabs.get(tabId);
            if (tab) {
                if (!tab.viewers.has(viewer)) return { ok: false, error: 'viewer disconnected' };
                tab.viewerSizes.set(viewer, { width: op.width, height: op.height });
                if (op.op === 'claimViewport') tab.viewportOwner = viewer;
                if (tab.viewportOwner !== viewer) return { ok: true, state: await pageState(tab) };
                const run = tab.opChain.then(async () => {
                    if (tab.viewportOwner !== viewer) return { ok: true, state: await pageState(tab) };
                    const result = await runOp(tab, { ...op, op: 'resize' });
                    this.notifyPageState(tab);
                    return result;
                });
                tab.opChain = run.catch(() => { });
                return run;
            }
        }
        return this.dispatch(tabId, op);
    }

    isScreencasting(tabId: string): boolean {
        const tab = this.tabs.get(tabId);
        return !!tab && (tab.screencastRunning || tab.streamStarting !== null);
    }

    async dispatchInput(tabId: string, event: BrowserInputEvent, viewer?: (frame: ScreencastFrame) => void): Promise<void> {
        const tab = this.tabs.get(tabId);
        if (!tab) return;
        if (viewer) {
            if (!tab.viewers.has(viewer)) return;
            if (event.kind === 'reset') {
                if (tab.inputOwner !== viewer) return;
                tab.inputOwner = null;
            } else if (tab.inputOwner !== viewer) {
                if ((event.kind === 'mouse' && event.type === 'mouseReleased') || (event.kind === 'key' && event.type === 'keyUp')) return;
                if (tab.inputOwner && event.kind === 'mouse' && event.type === 'mouseMoved' && tab.input.hasHeldInput) return;
                if (tab.inputOwner) void tab.input.enqueue({ kind: 'reset' });
                tab.inputOwner = viewer;
            }
        }
        tab.lastUsedAt = Date.now();
        await tab.input.enqueue(event);
    }

    async shutdown(): Promise<void> {
        this.shuttingDown = true;
        if (this.idleTimer) { clearInterval(this.idleTimer); this.idleTimer = null; }
        if (this.publishTimer) { clearTimeout(this.publishTimer); this.publishTimer = null; }
        const tabs = [...this.tabs.values()];
        for (const tab of tabs) {
            await this.saveStorageState(tab);
            this.teardownTab(tab);
        }
        if (this.browser?.isConnected()) {
            await this.browser.close().catch(() => { });
        }
        this.browser = null;
    }

    removeProfile(tabId: string): void {
        rmSync(this.profileDir(tabId), { recursive: true, force: true });
        rmSync(this.storageStatePath(), { force: true });
    }
}
