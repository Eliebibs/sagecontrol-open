import type { BrowserContext, Page, CDPSession } from 'playwright-core';
import type { BrowserPageState } from '@slopus/happy-wire';
import type { BrowserInputQueue } from './service-input';

export interface ScreencastFrame {
    data: Buffer;
    width: number;
    height: number;
}

export interface TabBrowser {
    tabId: string;
    context: BrowserContext;
    page: Page;
    cdp: CDPSession | null;
    controlCdp: CDPSession | null;
    controlPage: Page | null;
    controlStarting: Promise<CDPSession> | null;
    input: BrowserInputQueue;
    inputOwner: ((frame: ScreencastFrame) => void) | null;
    loading: boolean;
    latestFrame: ScreencastFrame | null;
    streamGeneration: number;
    streamStarting: Promise<void> | null;
    viewers: Set<(frame: ScreencastFrame) => void>;
    viewportOwner: ((frame: ScreencastFrame) => void) | null;
    viewerSizes: Map<(frame: ScreencastFrame) => void, { width: number; height: number }>;
    stateListeners: Set<(state: BrowserPageState) => void>;
    screencastRunning: boolean;
    screencastRestartTimer: NodeJS.Timeout | null;
    viewport: { width: number; height: number };
    lastUsedAt: number;
    saveTimer: NodeJS.Timeout | null;
    opChain: Promise<unknown>;
}
