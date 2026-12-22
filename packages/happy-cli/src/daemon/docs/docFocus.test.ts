import { afterEach, describe, expect, it } from 'vitest';

import {
    clearDocFocus,
    focusListenerCount,
    onDocFocus,
    pendingFocusCount,
    requestDocFocus,
    takeDocFocus,
} from './docFocus';
import type { DocMeta } from '@slopus/happy-wire';

const meta = (id: string): DocMeta => ({
    id,
    title: id,
    revision: 'rev',
    size: 1,
    updatedAt: Date.now(),
});

afterEach(() => clearDocFocus());

describe('focus requests', () => {
    it('delivers a request to the session that asked', () => {
        requestDocFocus('session-a', meta('file:a.md'));
        expect(takeDocFocus('session-a')?.id).toBe('file:a.md');
    });

    it('delivers only once', () => {
        requestDocFocus('session-a', meta('file:a.md'));
        expect(takeDocFocus('session-a')).not.toBeNull();
        expect(takeDocFocus('session-a')).toBeNull();
    });

    it('does not leak across sessions', () => {
        requestDocFocus('session-a', meta('file:a.md'));
        expect(takeDocFocus('session-b')).toBeNull();
    });

    it('lets a newer request supersede an older one', () => {
        requestDocFocus('session-a', meta('file:old.md'));
        requestDocFocus('session-a', meta('file:new.md'));
        expect(takeDocFocus('session-a')?.id).toBe('file:new.md');
        expect(pendingFocusCount()).toBe(0);
    });

    it('notifies a listener so a parked watch wakes immediately', () => {
        let woke = 0;
        onDocFocus('session-a', () => { woke += 1; });
        requestDocFocus('session-a', meta('file:a.md'));
        expect(woke).toBe(1);
    });

    it('stops notifying after unsubscribe, and drops the entry', () => {
        const unsubscribe = onDocFocus('session-a', () => {
            throw new Error('must not fire after unsubscribe');
        });
        expect(focusListenerCount()).toBe(1);
        unsubscribe();
        expect(focusListenerCount()).toBe(0);
        requestDocFocus('session-a', meta('file:a.md'));
        expect(takeDocFocus('session-a')).not.toBeNull();
    });

    it('keeps one entry while several watches share a session', () => {
        const first = onDocFocus('session-a', () => {});
        const second = onDocFocus('session-a', () => {});
        expect(focusListenerCount()).toBe(1);
        first();
        expect(focusListenerCount()).toBe(1);
        second();
        expect(focusListenerCount()).toBe(0);
    });

    it('clearDocFocus drains pending and listeners', () => {
        requestDocFocus('session-a', meta('file:a.md'));
        onDocFocus('session-b', () => {});
        clearDocFocus();
        expect(pendingFocusCount()).toBe(0);
        expect(focusListenerCount()).toBe(0);
    });
});
