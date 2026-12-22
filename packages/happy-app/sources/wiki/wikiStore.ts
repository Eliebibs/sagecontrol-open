import { create } from 'zustand';

import { storage } from '@/sync/storage';
import {
    wikiListRPC,
    wikiReadRPC,
    wikiSearchRPC,
    type WikiFileEntry,
    type WikiSearchHit,
    type WikiListResult,
    type WikiReadResult,
    type WikiSearchResult,
} from '@/sync/ops';

export type { WikiFileEntry, WikiSearchHit };

export const WIKI_SEARCH_DEBOUNCE_MS = 220;

export interface WikiSessionState {
    files: WikiFileEntry[] | null;
    listing: boolean;
    listError: string | null;
    selectedPath: string | null;
    content: string | null;
    reading: boolean;
    readError: string | null;
    query: string;
    hits: WikiSearchHit[] | null;
    searching: boolean;
    searchError: string | null;
    listTruncated: boolean;
    readTruncated: boolean;
    searchTruncated: boolean;
}

const EMPTY_SESSION: WikiSessionState = {
    files: null,
    listing: false,
    listError: null,
    selectedPath: null,
    content: null,
    reading: false,
    readError: null,
    query: '',
    hits: null,
    searching: false,
    searchError: null,
    listTruncated: false,
    readTruncated: false,
    searchTruncated: false,
};

interface WikiTransport {
    list(machineId: string, sessionId: string): Promise<WikiListResult>;
    read(machineId: string, sessionId: string, path: string): Promise<WikiReadResult>;
    search(machineId: string, sessionId: string, query: string): Promise<WikiSearchResult>;
}

const rpcTransport: WikiTransport = {
    list: wikiListRPC,
    read: wikiReadRPC,
    search: wikiSearchRPC,
};

const fixtures = new Map<string, WikiTransport>();

function transportFor(sessionId: string): WikiTransport {
    return fixtures.get(sessionId) ?? rpcTransport;
}

interface WikiState {
    sessions: Record<string, WikiSessionState>;
    loadFiles(sessionId: string, machineId: string, force?: boolean): Promise<void>;
    openFile(sessionId: string, machineId: string, path: string): Promise<void>;
    closeFile(sessionId: string): void;
    setQuery(sessionId: string, machineId: string, query: string): void;
    runSearch(sessionId: string, machineId: string, query: string): Promise<void>;
    clear(sessionId: string): void;
    reset(): void;
}

function patch(
    sessions: Record<string, WikiSessionState>,
    sessionId: string,
    next: Partial<WikiSessionState>,
): Record<string, WikiSessionState> {
    const cur = sessions[sessionId] ?? EMPTY_SESSION;
    return { ...sessions, [sessionId]: { ...cur, ...next } };
}

const searchTimers = new Map<string, ReturnType<typeof setTimeout>>();

export const wikiStore = create<WikiState>()((set, get) => ({
    sessions: {},

    loadFiles: async (sessionId, machineId, force) => {
        const cur = get().sessions[sessionId] ?? EMPTY_SESSION;
        if (cur.listing) return;
        if (cur.files && !force) return;
        set((s) => ({ sessions: patch(s.sessions, sessionId, { listing: true, listError: null }) }));
        const result = await transportFor(sessionId).list(machineId, sessionId);
        set((s) => ({
            sessions: patch(s.sessions, sessionId, {
                listing: false,
                files: result.files ?? (s.sessions[sessionId]?.files ?? null),
                listError: result.error ?? null,
                listTruncated: !!result.truncated,
            }),
        }));
    },

    openFile: async (sessionId, machineId, path) => {
        set((s) => ({
            sessions: patch(s.sessions, sessionId, {
                selectedPath: path,
                content: null,
                reading: true,
                readError: null,
            }),
        }));
        const result = await transportFor(sessionId).read(machineId, sessionId, path);
        set((s) => {
            if (s.sessions[sessionId]?.selectedPath !== path) return s;
            return {
                sessions: patch(s.sessions, sessionId, {
                    reading: false,
                    content: result.content ?? null,
                    readError: result.error ?? null,
                    readTruncated: !!result.truncated,
                }),
            };
        });
    },

    closeFile: (sessionId) => set((s) => ({
        sessions: patch(s.sessions, sessionId, {
            selectedPath: null,
            content: null,
            reading: false,
            readError: null,
        }),
    })),

    setQuery: (sessionId, machineId, query) => {
        set((s) => ({ sessions: patch(s.sessions, sessionId, { query }) }));
        const pending = searchTimers.get(sessionId);
        if (pending) clearTimeout(pending);
        if (query.trim().length === 0) {
            set((s) => ({
                sessions: patch(s.sessions, sessionId, { hits: null, searching: false, searchError: null }),
            }));
            return;
        }
        searchTimers.set(sessionId, setTimeout(() => {
            searchTimers.delete(sessionId);
            void get().runSearch(sessionId, machineId, query);
        }, WIKI_SEARCH_DEBOUNCE_MS));
    },

    runSearch: async (sessionId, machineId, query) => {
        const trimmed = query.trim();
        if (!trimmed) return;
        set((s) => ({ sessions: patch(s.sessions, sessionId, { searching: true, searchError: null }) }));
        const result = await transportFor(sessionId).search(machineId, sessionId, trimmed);
        set((s) => {
            if ((s.sessions[sessionId]?.query ?? '').trim() !== trimmed) return s;
            return {
                sessions: patch(s.sessions, sessionId, {
                    searching: false,
                    hits: result.hits ?? [],
                    searchError: result.error ?? null,
                    searchTruncated: !!result.truncated,
                }),
            };
        });
    },

    clear: (sessionId) => set((s) => {
        if (!s.sessions[sessionId]) return s;
        const sessions = { ...s.sessions };
        delete sessions[sessionId];
        return { sessions };
    }),

    reset: () => set({ sessions: {} }),
}));

export function wikiSession(sessionId: string): WikiSessionState {
    return wikiStore.getState().sessions[sessionId] ?? EMPTY_SESSION;
}

export function useWikiSession(sessionId: string): WikiSessionState {
    return wikiStore((s) => s.sessions[sessionId] ?? EMPTY_SESSION);
}

export const WIKI_PANEL_KEY = 'wiki' as const;

export function openWikiPanel(): void {
    const cur = storage.getState().localSettings.sidebarPanelsOpen;
    const open = cur.includes(WIKI_PANEL_KEY) ? cur : [...cur, WIKI_PANEL_KEY];
    storage.getState().applyLocalSettings({
        sidebarPanelsOpen: open,
        sidebarPanelActive: WIKI_PANEL_KEY,
    });
}

export function closeWikiPanel(): void {
    const state = storage.getState().localSettings;
    const open = state.sidebarPanelsOpen.filter((p) => p !== WIKI_PANEL_KEY);
    const active = state.sidebarPanelActive === WIKI_PANEL_KEY
        ? (open[open.length - 1] ?? null)
        : state.sidebarPanelActive;
    storage.getState().applyLocalSettings({
        sidebarPanelsOpen: open,
        sidebarPanelActive: active,
    });
}

export function isWikiPanelOpen(): boolean {
    return storage.getState().localSettings.sidebarPanelsOpen.includes(WIKI_PANEL_KEY);
}

export interface WikiFixture {
    files: Record<string, string>;
    failWith?: string;
}

export function injectWikiFixture(sessionId: string, fixture: WikiFixture | null): void {
    if (!fixture) {
        fixtures.delete(sessionId);
        wikiStore.getState().clear(sessionId);
        return;
    }
    const { files, failWith } = fixture;
    const entries: WikiFileEntry[] = Object.entries(files).map(([path, content], i) => ({
        path,
        size: content.length,
        mtime: 1_700_000_000_000 + i,
    }));
    fixtures.set(sessionId, {
        async list() {
            return failWith ? { ok: false, error: failWith } : { ok: true, files: entries };
        },
        async read(_m, _s, path) {
            if (failWith) return { ok: false, error: failWith };
            const content = files[path];
            return content === undefined
                ? { ok: false, error: `not found: ${path}` }
                : { ok: true, content };
        },
        async search(_m, _s, query) {
            if (failWith) return { ok: false, error: failWith };
            const needle = query.toLowerCase();
            const hits: WikiSearchHit[] = [];
            for (const [path, content] of Object.entries(files)) {
                if (path.toLowerCase().includes(needle)) {
                    hits.push({ path, line: 0, text: path });
                    continue;
                }
                const lines = content.split('\n');
                for (let i = 0; i < lines.length; i++) {
                    if (lines[i].toLowerCase().includes(needle)) {
                        hits.push({ path, line: i + 1, text: lines[i] });
                    }
                }
            }
            return { ok: true, hits };
        },
    });
    wikiStore.getState().clear(sessionId);
}

if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof globalThis !== 'undefined') {
    (globalThis as Record<string, unknown>).__sageWiki = {
        open: openWikiPanel,
        close: closeWikiPanel,
        state: () => ({
            open: isWikiPanelOpen(),
            active: storage.getState().localSettings.sidebarPanelActive,
            sessions: wikiStore.getState().sessions,
        }),
        injectFixture: injectWikiFixture,
        store: wikiStore,
    };
}
