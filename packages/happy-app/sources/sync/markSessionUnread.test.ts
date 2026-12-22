import { describe, it, expect, beforeEach } from 'vitest';

function makeStore() {
    let unread = new Set<string>();
    let currentViewing: string | null = null;
    let rebuilds = 0;

    return {
        get unread() { return unread; },
        get currentViewing() { return currentViewing; },
        get rebuilds() { return rebuilds; },

        markSessionUnread(id: string) {
            if (unread.has(id)) return;
            const next = new Set(unread);
            next.add(id);
            unread = next;
            rebuilds++;
        },
        markSessionRead(id: string) {
            if (!unread.has(id)) return;
            const next = new Set(unread);
            next.delete(id);
            unread = next;
            rebuilds++;
        },
        setCurrentViewingSession(id: string | null) {
            if (currentViewing === id) return;
            const next = id && unread.has(id)
                ? (() => { const s = new Set(unread); s.delete(id); return s; })()
                : unread;
            currentViewing = id;
            if (next !== unread) { unread = next; rebuilds++; }
        },
    };
}

let store: ReturnType<typeof makeStore>;
beforeEach(() => { store = makeStore(); });

describe('markSessionUnread', () => {
    it('marks a read session unread', () => {
        store.markSessionUnread('s1');
        expect(store.unread.has('s1')).toBe(true);
    });

    it('survives the chat you are currently viewing staying open', () => {
        store.setCurrentViewingSession('s1');
        store.markSessionUnread('s1');

        store.setCurrentViewingSession('s1');
        expect(store.unread.has('s1')).toBe(true);
    });

    it('is cleared when the user actually moves to that chat', () => {
        store.markSessionUnread('s1');
        store.setCurrentViewingSession('s2');
        store.setCurrentViewingSession('s1');
        expect(store.unread.has('s1')).toBe(false);
    });

    it('is cleared when pane focus lands on it, matching the desktop rule', () => {
        store.markSessionUnread('s1');
        store.markSessionRead('s1');
        expect(store.unread.has('s1')).toBe(false);
    });

    it('does not churn the session list when nothing changed', () => {
        store.markSessionUnread('s1');
        const after = store.rebuilds;
        store.markSessionUnread('s1');
        store.markSessionRead('s2');
        expect(store.rebuilds).toBe(after);
    });
});
