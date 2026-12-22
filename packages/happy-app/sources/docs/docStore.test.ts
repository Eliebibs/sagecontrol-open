import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/sync/storage', () => ({
    storage: { getState: () => ({ sessions: {} }) },
}));
vi.mock('@/sync/ops', () => ({
    docListRPC: async () => ({ ok: false, error: 'not used in tests' }),
    docReadRPC: async () => ({ ok: false, error: 'not used in tests' }),
    docWatchRPC: async () => ({ ok: false, error: 'not used in tests' }),
}));

import {
    activeLoopCount,
    docKey,
    docStore,
    injectDocTransport,
    resetDocStore,
    setDocFocusHandler,
    subscribeToDoc,
    type DocTransport,
} from './docStore';
import type { DocMeta } from '@/sync/ops';

const meta = (revision: string): DocMeta => ({
    id: 'file:a.md',
    title: 'A',
    revision,
    size: 1,
    updatedAt: 1,
});

function scriptedTransport(answers: Array<any>) {
    const reads = vi.fn(async () => ({ ok: true, meta: meta('r2'), content: 'fresh' }));
    let index = 0;
    const watch = vi.fn(async () => {
        const answer = answers[index] ?? { ok: true, timedOut: true };
        index += 1;
        await new Promise((r) => setTimeout(r, 1));
        return answer;
    });
    const transport: DocTransport = {
        list: vi.fn(async () => ({ ok: true, docs: [meta('r1')] })),
        read: reads as any,
        watch: watch as any,
    };
    return { transport, reads, watch };
}

afterEach(() => {
    resetDocStore();
    injectDocTransport(null);
});

describe('doc listing', () => {
    it('loads once and caches', async () => {
        const { transport } = scriptedTransport([]);
        injectDocTransport(transport);
        await docStore.getState().loadDocs('s1', 'm1');
        await docStore.getState().loadDocs('s1', 'm1');
        expect(transport.list).toHaveBeenCalledTimes(1);
        expect(docStore.getState().sessions.s1.docs).toHaveLength(1);
    });

    it('surfaces an error instead of throwing', async () => {
        injectDocTransport({
            list: async () => ({ ok: false, error: 'daemon offline' }),
            read: async () => ({ ok: false }),
            watch: async () => ({ ok: false }),
        });
        await docStore.getState().loadDocs('s1', 'm1');
        expect(docStore.getState().sessions.s1.listError).toBe('daemon offline');
    });
});

describe('the live loop', () => {
    it('does NOT re-read when the revision is unchanged', async () => {
        const { transport, reads } = scriptedTransport([
            { ok: true, meta: meta('r1') },
            { ok: true, timedOut: true },
        ]);
        injectDocTransport(transport);
        docStore.setState({
            documents: {
                [docKey('s1', 'file:a.md')]: {
                    meta: meta('r1'), content: 'same', loading: false, error: null, truncated: false, gone: false,
                },
            },
        });

        const unsubscribe = subscribeToDoc('s1', 'm1', 'file:a.md');
        await new Promise((r) => setTimeout(r, 60));
        unsubscribe();

        expect(reads).not.toHaveBeenCalled();
        expect(docStore.getState().documents[docKey('s1', 'file:a.md')].content).toBe('same');
    });

    it('re-reads and updates when the revision moves', async () => {
        const { transport, reads } = scriptedTransport([{ ok: true, meta: meta('r2') }]);
        injectDocTransport(transport);
        docStore.setState({
            documents: {
                [docKey('s1', 'file:a.md')]: {
                    meta: meta('r1'), content: 'old', loading: false, error: null, truncated: false, gone: false,
                },
            },
        });

        const unsubscribe = subscribeToDoc('s1', 'm1', 'file:a.md');
        await new Promise((r) => setTimeout(r, 60));
        unsubscribe();

        expect(reads).toHaveBeenCalledTimes(1);
        expect(docStore.getState().documents[docKey('s1', 'file:a.md')].content).toBe('fresh');
    });

    it('shares one loop between viewers and stops on the last release', async () => {
        const { transport } = scriptedTransport([]);
        injectDocTransport(transport);

        const first = subscribeToDoc('s1', 'm1', 'file:a.md');
        const second = subscribeToDoc('s1', 'm1', 'file:a.md');
        expect(activeLoopCount()).toBe(1);

        first();
        expect(activeLoopCount()).toBe(1);
        second();
        expect(activeLoopCount()).toBe(0);
    });

    it('leaks no loops across many subscribe/unsubscribe cycles', async () => {
        const { transport } = scriptedTransport([]);
        injectDocTransport(transport);
        for (let i = 0; i < 20; i++) {
            const unsubscribe = subscribeToDoc('s1', 'm1', `file:doc-${i}.md`);
            await new Promise((r) => setTimeout(r, 2));
            unsubscribe();
        }
        expect(activeLoopCount()).toBe(0);
    });

    it('delivers an agent focus request to the registered handler', async () => {
        const focused: string[] = [];
        setDocFocusHandler((_sessionId, m) => focused.push(m.id));
        const { transport } = scriptedTransport([
            { ok: true, focus: { ...meta('r1'), id: 'file:b.md' }, timedOut: true },
        ]);
        injectDocTransport(transport);

        const unsubscribe = subscribeToDoc('s1', 'm1', 'file:a.md');
        await new Promise((r) => setTimeout(r, 60));
        unsubscribe();

        expect(focused).toEqual(['file:b.md']);
    });

    it('stops watching a document that has gone', async () => {
        const { transport } = scriptedTransport([{ ok: true, gone: true }]);
        injectDocTransport(transport);
        const unsubscribe = subscribeToDoc('s1', 'm1', 'file:a.md');
        await new Promise((r) => setTimeout(r, 60));
        expect(docStore.getState().documents[docKey('s1', 'file:a.md')].gone).toBe(true);
        expect(activeLoopCount()).toBe(0);
        unsubscribe();
    });

    it('backs off instead of hot-looping when the daemon fails', async () => {
        const { transport, watch } = scriptedTransport(
            Array.from({ length: 30 }, () => ({ ok: false, error: 'offline' })),
        );
        injectDocTransport(transport);
        const unsubscribe = subscribeToDoc('s1', 'm1', 'file:a.md');
        await new Promise((r) => setTimeout(r, 80));
        unsubscribe();
        expect(watch.mock.calls.length).toBeLessThan(5);
    });

    it('makes no further calls after unsubscribe', async () => {
        const { transport, watch } = scriptedTransport([]);
        injectDocTransport(transport);
        const unsubscribe = subscribeToDoc('s1', 'm1', 'file:a.md');
        await new Promise((r) => setTimeout(r, 20));
        unsubscribe();
        const afterRelease = watch.mock.calls.length;
        await new Promise((r) => setTimeout(r, 60));
        expect(watch.mock.calls.length).toBeLessThanOrEqual(afterRelease + 1);
    });
});
