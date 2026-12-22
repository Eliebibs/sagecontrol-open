import { create } from 'zustand';

import { storage } from '@/sync/storage';
import {
    docListRPC,
    docReadRPC,
    docWatchRPC,
    type DocListResult,
    type DocMeta,
    type DocReadResult,
    type DocWatchResult,
} from '@/sync/ops';

export type { DocMeta };

const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 30_000;

export interface DocSessionState {
    docs: DocMeta[] | null;
    listing: boolean;
    listError: string | null;
    listTruncated: boolean;
}

export interface DocContentState {
    meta: DocMeta | null;
    content: string | null;
    loading: boolean;
    error: string | null;
    truncated: boolean;
    gone: boolean;
}

interface DocState {
    sessions: Record<string, DocSessionState>;
    documents: Record<string, DocContentState>;
    loadDocs: (sessionId: string, machineId: string, force?: boolean) => Promise<void>;
    openDoc: (sessionId: string, machineId: string, docId: string) => Promise<void>;
}

const EMPTY_SESSION: DocSessionState = { docs: null, listing: false, listError: null, listTruncated: false };
const EMPTY_DOCUMENT: DocContentState = {
    meta: null, content: null, loading: false, error: null, truncated: false, gone: false,
};

export function docKey(sessionId: string, docId: string): string {
    return `${sessionId}::${docId}`;
}

function patch<T>(map: Record<string, T>, key: string, next: Partial<T>, empty: T): Record<string, T> {
    return { ...map, [key]: { ...(map[key] ?? empty), ...next } };
}

export const docStore = create<DocState>()((set, get) => ({
    sessions: {},
    documents: {},

    loadDocs: async (sessionId, machineId, force) => {
        const current = get().sessions[sessionId] ?? EMPTY_SESSION;
        if (current.listing) return;
        if (current.docs && !force) return;
        set((s) => ({ sessions: patch(s.sessions, sessionId, { listing: true, listError: null }, EMPTY_SESSION) }));
        const result: DocListResult = await transport().list(machineId, sessionId);
        set((s) => ({
            sessions: patch(s.sessions, sessionId, {
                listing: false,
                docs: result.docs ?? (s.sessions[sessionId]?.docs ?? null),
                listError: result.error ?? null,
                listTruncated: !!result.truncated,
            }, EMPTY_SESSION),
        }));
    },

    openDoc: async (sessionId, machineId, docId) => {
        const key = docKey(sessionId, docId);
        const existing = get().documents[key];
        if (existing?.content !== null && existing?.content !== undefined && !existing.gone) return;
        set((s) => ({ documents: patch(s.documents, key, { loading: true, error: null }, EMPTY_DOCUMENT) }));
        const result: DocReadResult = await transport().read(machineId, sessionId, docId);
        set((s) => ({
            documents: patch(s.documents, key, {
                loading: false,
                meta: result.meta ?? null,
                content: result.content ?? null,
                error: result.error ?? null,
                truncated: !!result.truncated,
                gone: false,
            }, EMPTY_DOCUMENT),
        }));
    },
}));

type Loop = { viewers: number; cancelled: boolean };

const loops = new Map<string, Loop>();

export function activeLoopCount(): number {
    return loops.size;
}

type FocusHandler = (sessionId: string, meta: DocMeta) => void;
let focusHandler: FocusHandler | null = null;

export function setDocFocusHandler(handler: FocusHandler | null): void {
    focusHandler = handler;
}

export function subscribeToDoc(sessionId: string, machineId: string, docId: string): () => void {
    const key = docKey(sessionId, docId);
    const existing = loops.get(key);
    if (existing) {
        existing.viewers += 1;
        return () => releaseDoc(key);
    }

    const loop: Loop = { viewers: 1, cancelled: false };
    loops.set(key, loop);
    void runWatchLoop(sessionId, machineId, docId, key, loop);
    return () => releaseDoc(key);
}

function releaseDoc(key: string): void {
    const loop = loops.get(key);
    if (!loop) return;
    loop.viewers -= 1;
    if (loop.viewers > 0) return;
    loop.cancelled = true;
    loops.delete(key);
}

async function runWatchLoop(
    sessionId: string,
    machineId: string,
    docId: string,
    key: string,
    loop: Loop,
): Promise<void> {
    let failures = 0;
    while (!loop.cancelled) {
        const showing = docStore.getState().documents[key]?.meta?.revision;
        const result: DocWatchResult = await transport().watch(machineId, sessionId, docId, showing);
        if (loop.cancelled) return;

        if (!result.ok) {
            failures += 1;
            const delay = Math.min(RETRY_MIN_MS * 2 ** (failures - 1), RETRY_MAX_MS);
            await sleep(delay);
            continue;
        }
        failures = 0;

        if (result.focus && focusHandler) focusHandler(sessionId, result.focus);

        if (result.gone) {
            docStore.setState((s) => ({
                documents: patch(s.documents, key, { gone: true }, EMPTY_DOCUMENT),
            }));
            loops.delete(key);
            return;
        }

        if (result.timedOut) continue;

        if (!result.meta || result.meta.revision === showing) continue;

        const fresh = await transport().read(machineId, sessionId, docId);
        if (loop.cancelled) return;
        if (!fresh.ok) continue;
        docStore.setState((s) => ({
            documents: patch(s.documents, key, {
                meta: fresh.meta ?? null,
                content: fresh.content ?? null,
                truncated: !!fresh.truncated,
                error: null,
                gone: false,
            }, EMPTY_DOCUMENT),
        }));
    }
}

function sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
}

export function useDocSession(sessionId: string): DocSessionState {
    return docStore((s) => s.sessions[sessionId] ?? EMPTY_SESSION);
}

export function useDocContent(sessionId: string, docId: string | undefined): DocContentState {
    return docStore((s) => (docId ? s.documents[docKey(sessionId, docId)] ?? EMPTY_DOCUMENT : EMPTY_DOCUMENT));
}

export function machineForSession(sessionId: string): string | null {
    return storage.getState().sessions[sessionId]?.metadata?.machineId ?? null;
}

export interface DocTransport {
    list: (machineId: string, sessionId: string) => Promise<DocListResult>;
    read: (machineId: string, sessionId: string, docId: string) => Promise<DocReadResult>;
    watch: (machineId: string, sessionId: string, docId: string, revision?: string) => Promise<DocWatchResult>;
}

const RPC_TRANSPORT: DocTransport = {
    list: docListRPC,
    read: docReadRPC,
    watch: docWatchRPC,
};

let injected: DocTransport | null = null;

function transport(): DocTransport {
    return injected ?? RPC_TRANSPORT;
}

export function injectDocTransport(next: DocTransport | null): void {
    injected = next;
}

export function resetDocStore(): void {
    for (const loop of loops.values()) loop.cancelled = true;
    loops.clear();
    focusHandler = null;
    docStore.setState({ sessions: {}, documents: {} });
}
