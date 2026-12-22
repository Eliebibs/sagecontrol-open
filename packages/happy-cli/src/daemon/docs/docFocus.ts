import type { DocMeta } from '@slopus/happy-wire';

const FOCUS_TTL_MS = 60_000;

type FocusRequest = { meta: DocMeta; requestedAt: number };

const pending = new Map<string, FocusRequest>();

const listeners = new Map<string, Set<() => void>>();

export function requestDocFocus(sessionId: string, meta: DocMeta): void {
    pending.set(sessionId, { meta, requestedAt: Date.now() });
    for (const listener of listeners.get(sessionId) ?? []) listener();
}

export function onDocFocus(sessionId: string, listener: () => void): () => void {
    let set = listeners.get(sessionId);
    if (!set) {
        set = new Set();
        listeners.set(sessionId, set);
    }
    set.add(listener);
    return () => {
        const live = listeners.get(sessionId);
        if (!live) return;
        live.delete(listener);
        if (live.size === 0) listeners.delete(sessionId);
    };
}

export function focusListenerCount(): number {
    return listeners.size;
}

export function takeDocFocus(sessionId: string): DocMeta | null {
    const request = pending.get(sessionId);
    if (!request) return null;
    pending.delete(sessionId);
    if (Date.now() - request.requestedAt > FOCUS_TTL_MS) return null;
    return request.meta;
}

export function clearDocFocus(): void {
    pending.clear();
    listeners.clear();
}

export function pendingFocusCount(): number {
    return pending.size;
}
