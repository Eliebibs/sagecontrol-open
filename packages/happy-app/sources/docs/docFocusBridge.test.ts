import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const watchMock = vi.fn<(...args: any[]) => any>();
const addDocPane = vi.fn((_sessionId: string, _docId?: string): string | null => 'pane-new');
const setPaneDoc = vi.fn();
const focusLeaf = vi.fn();
let tabs: any[] = [];
let activeTabId: string | null = 'tab-1';
let localSettings: any = { sessionDocChips: {} };

vi.mock('@/sync/ops', () => ({
    docWatchRPC: (...args: any[]) => watchMock(...args),
}));
vi.mock('@/sync/storage', () => ({
    storage: {
        getState: () => ({
            localSettings,
            applyLocalSettings: (patch: any) => { localSettings = { ...localSettings, ...patch }; },
        }),
    },
}));
vi.mock('@/panes/panesStore', () => ({
    usePanesStore: {
        getState: () => ({ tabs, activeTabId, addDocPane, setPaneDoc, focusLeaf }),
    },
}));
vi.mock('./openDocPane', () => ({
    openDocPaneForSession: (sessionId: string, docId?: string) => addDocPane(sessionId, docId),
}));

import { bridgeWatchCount, stopAllDocFocusWatches, watchDocFocus } from './docFocusBridge';
import { docChipsFor } from './docChips';

const meta = (id: string) => ({ id, title: `Doc ${id}`, revision: 'r', size: 1, updatedAt: 1 });

function answerOnce(focus: any) {
    let served = false;
    watchMock.mockImplementation(async () => {
        if (served) return new Promise(() => {});
        served = true;
        return { ok: true, focus };
    });
}

beforeEach(() => {
    tabs = [];
    activeTabId = 'tab-1';
    localSettings = { sessionDocChips: {} };
    watchMock.mockReset();
    addDocPane.mockClear();
    setPaneDoc.mockClear();
    focusLeaf.mockClear();
});

afterEach(() => stopAllDocFocusWatches());

describe('doc_open with NO pane open (the shipped bug)', () => {
    it('CREATES a doc pane', async () => {
        tabs = [{ id: 'tab-1', root: { type: 'leaf', id: 'pane-1', sessionId: 's1' } }];
        answerOnce(meta('file:spec.md'));

        const stop = watchDocFocus('s1', 'm1');
        await new Promise((r) => setTimeout(r, 40));
        stop();

        expect(addDocPane).toHaveBeenCalledWith('s1', 'file:spec.md');
    });

    it('records a chip so the document survives the chat scrolling away', async () => {
        tabs = [{ id: 'tab-1', root: { type: 'leaf', id: 'pane-1', sessionId: 's1' } }];
        answerOnce(meta('file:spec.md'));
        const stop = watchDocFocus('s1', 'm1');
        await new Promise((r) => setTimeout(r, 40));
        stop();

        expect(docChipsFor('s1')).toEqual([{ id: 'file:spec.md', title: 'Doc file:spec.md' }]);
    });
});

describe('doc_open with a pane already open', () => {
    it('retargets rather than stacking a second pane', async () => {
        tabs = [{
            id: 'tab-1',
            root: {
                type: 'split', id: 'sp', direction: 'row', sizes: [0.5, 0.5],
                children: [
                    { type: 'leaf', id: 'pane-1', sessionId: 's1' },
                    { type: 'leaf', id: 'pane-doc', kind: 'doc', sessionId: 's1', docId: 'file:old.md' },
                ],
            },
        }];
        answerOnce(meta('file:new.md'));

        const stop = watchDocFocus('s1', 'm1');
        await new Promise((r) => setTimeout(r, 40));
        stop();

        expect(setPaneDoc).toHaveBeenCalledWith('pane-doc', 'file:new.md');
        expect(addDocPane).not.toHaveBeenCalled();
    });
});

describe('the watch itself', () => {
    it('shares one watch per session and tears down on release', async () => {
        watchMock.mockImplementation(() => new Promise(() => {}));
        const stop = watchDocFocus('s1', 'm1');
        watchDocFocus('s1', 'm1');
        expect(bridgeWatchCount()).toBe(1);
        stop();
        expect(bridgeWatchCount()).toBe(0);
    });

    it('backs off instead of hot-looping when the daemon is down', async () => {
        watchMock.mockImplementation(async () => ({ ok: false, error: 'offline' }));
        const stop = watchDocFocus('s1', 'm1');
        await new Promise((r) => setTimeout(r, 80));
        stop();
        expect(watchMock.mock.calls.length).toBeLessThan(4);
    });

    it('ignores an answer with no focus (a plain hold expiry)', async () => {
        let served = false;
        watchMock.mockImplementation(async () => {
            if (served) return new Promise(() => {});
            served = true;
            return { ok: true, timedOut: true };
        });
        const stop = watchDocFocus('s1', 'm1');
        await new Promise((r) => setTimeout(r, 40));
        stop();
        expect(addDocPane).not.toHaveBeenCalled();
        expect(setPaneDoc).not.toHaveBeenCalled();
    });
});

describe('chips', () => {
    it('moves a re-opened document to the front instead of duplicating it', async () => {
        tabs = [{ id: 'tab-1', root: { type: 'leaf', id: 'pane-1', sessionId: 's1' } }];
        localSettings = {
            sessionDocChips: {
                s1: [{ id: 'file:a.md', title: 'A' }, { id: 'file:b.md', title: 'B' }],
            },
        };
        answerOnce(meta('file:b.md'));
        const stop = watchDocFocus('s1', 'm1');
        await new Promise((r) => setTimeout(r, 40));
        stop();

        const chips = docChipsFor('s1');
        expect(chips[0].id).toBe('file:b.md');
        expect(chips.filter((c) => c.id === 'file:b.md')).toHaveLength(1);
    });
});
