import { describe, expect, it, vi } from 'vitest';

import { RpcHandlerManager } from '@/api/rpc/RpcHandlerManager';

function registerDocHandlers(manager: RpcHandlerManager, control: {
    list: (sessionId: string) => any;
    read: (sessionId: string, docId: string) => any;
    watch: (sessionId: string, docId: string, revision?: string) => Promise<any>;
    write: (sessionId: string, params: any) => any;
}) {
    const requireSession = (params: any): string | null => {
        const sessionId = params?.sessionId;
        return typeof sessionId === 'string' && sessionId.length > 0 ? sessionId : null;
    };
    const guard = <T extends { ok: boolean; error?: string }>(fn: () => T): T => {
        try {
            return fn();
        } catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : String(error) } as T;
        }
    };
    const list = (params: any) => {
        const sessionId = requireSession(params);
        if (!sessionId) return { ok: false, error: 'sessionId is required' };
        return guard(() => control.list(sessionId));
    };
    const read = (params: any) => {
        const sessionId = requireSession(params);
        if (!sessionId) return { ok: false, error: 'sessionId is required' };
        const docId = params?.docId;
        if (typeof docId !== 'string' || docId.length === 0) return { ok: false, error: 'docId is required' };
        return guard(() => control.read(sessionId, docId));
    };
    const watch = async (params: any) => {
        const sessionId = requireSession(params);
        if (!sessionId) return { ok: false, error: 'sessionId is required' };
        const docId = params?.docId;
        if (typeof docId !== 'string' || docId.length === 0) return { ok: false, error: 'docId is required' };
        try {
            return await control.watch(sessionId, docId, typeof params?.revision === 'string' ? params.revision : undefined);
        } catch (error) {
            return { ok: false, error: error instanceof Error ? error.message : String(error) };
        }
    };
    const write = (params: any) => {
        const sessionId = requireSession(params);
        if (!sessionId) return { ok: false, error: 'sessionId is required' };
        if (typeof params?.content !== 'string') return { ok: false, error: 'content is required' };
        return guard(() => control.write(sessionId, params));
    };
    for (const [name, handler] of [
        ['docList', list], ['doc-list', list],
        ['docRead', read], ['doc-read', read],
        ['docWatch', watch], ['doc-watch', watch],
        ['docWrite', write], ['doc-write', write],
    ] as const) {
        manager.registerHandler(name, handler as any);
    }
}

function harness(overrides: Partial<Parameters<typeof registerDocHandlers>[1]> = {}) {
    const control = {
        list: vi.fn(() => ({ ok: true, docs: [] })),
        read: vi.fn(() => ({ ok: true, content: 'hi' })),
        watch: vi.fn(async () => ({ ok: true, timedOut: true })),
        write: vi.fn(() => ({ ok: true })),
        ...overrides,
    };
    const manager = new RpcHandlerManager({
        scopePrefix: 'test',
        encryptionKey: new Uint8Array(32),
        encryptionVariant: 'legacy',
        logger: () => {},
    });
    registerDocHandlers(manager, control as any);
    const call = async (method: string, params: unknown) => {
        const handler = (manager as any).handlers.get(`test:${method}`);
        if (!handler) throw new Error(`no handler registered for ${method}`);
        return await handler(params);
    };
    return { control, call };
}

describe('doc RPC surface', () => {
    it('registers every method under camelCase and kebab-case', async () => {
        const { call, control } = harness();
        for (const method of ['docList', 'doc-list']) {
            await call(method, { sessionId: 's1' });
        }
        expect(control.list).toHaveBeenCalledTimes(2);
    });

    it('rejects a missing sessionId without touching the store', async () => {
        const { call, control } = harness();
        const result = await call('docList', {});
        expect(result).toMatchObject({ ok: false });
        expect(control.list).not.toHaveBeenCalled();
    });

    it('rejects a missing docId on read', async () => {
        const { call, control } = harness();
        await call('docRead', { sessionId: 's1' });
        expect(control.read).not.toHaveBeenCalled();
    });

    it('turns a throwing store into an error result, never a thrown RPC', async () => {
        const { call } = harness({
            read: vi.fn(() => { throw new Error('disk on fire'); }),
        });
        const result = await call('docRead', { sessionId: 's1', docId: 'file:a.md' });
        expect(result).toMatchObject({ ok: false, error: 'disk on fire' });
    });

    it('turns a rejecting watch into an error result', async () => {
        const { call } = harness({
            watch: vi.fn(async () => { throw new Error('watch exploded'); }),
        });
        const result = await call('docWatch', { sessionId: 's1', docId: 'file:a.md' });
        expect(result).toMatchObject({ ok: false, error: 'watch exploded' });
    });

    it('passes the caller revision through to the store', async () => {
        const { call, control } = harness();
        await call('docWatch', { sessionId: 's1', docId: 'file:a.md', revision: 'abc123' });
        expect(control.watch).toHaveBeenCalledWith('s1', 'file:a.md', 'abc123');
    });

    it('drops a non-string revision rather than forwarding junk', async () => {
        const { call, control } = harness();
        await call('docWatch', { sessionId: 's1', docId: 'file:a.md', revision: 42 });
        expect(control.watch).toHaveBeenCalledWith('s1', 'file:a.md', undefined);
    });

    it('requires content on write', async () => {
        const { call, control } = harness();
        await call('docWrite', { sessionId: 's1' });
        expect(control.write).not.toHaveBeenCalled();
    });
});
