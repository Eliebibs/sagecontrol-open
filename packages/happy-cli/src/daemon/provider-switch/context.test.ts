import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import type { Metadata } from '@/api/types';
import type { ApiSessionClient } from '@/api/apiSession';
const fixture = vi.hoisted(() => ({ dir: '' }));
vi.mock('@/configuration', () => ({ configuration: { get happyHomeDir() { return fixture.dir; } } }));
afterEach(() => {
    vi.unstubAllEnvs(); vi.resetModules();
    if (fixture.dir) rmSync(fixture.dir, { recursive: true, force: true });
});

async function setup() {
    fixture.dir = mkdtempSync(join(tmpdir(), 'provider-context-'));
    vi.stubEnv('HAPPY_RECONNECT_SESSION_ID', 'chat');
    const context = await import('./context');
    const path = context.createContextDirectory('chat');
    context.writeContext(path, {
        version: 1, sessionId: 'chat', provider: 'codex', throughSeq: 125,
        context: 'original mission and complete historical events',
        digest: createHash('sha256').update('original mission and complete historical events').digest('hex'),
        archivePath: join(fixture.dir, 'archive.jsonl'),
        metadata: { summary: { text: 'Persistent title', updatedAt: 1 }, isSideChat: true, parentSessionId: 'parent' } as Metadata,
    });
    return { context, path };
}

describe('runtime context bootstrap', () => {
    it('loads durable context on an ordinary resume too', async () => {
        const { context } = await setup();
        expect(context.providerContextInstructions()).toContain('original mission');
    });
    it('fails closed when the context digest does not match', async () => {
        const { context, path } = await setup();
        writeFileSync(path, JSON.stringify({ version: 1, sessionId: 'chat', context: 'corrupt', digest: 'wrong' }));
        expect(() => context.readProviderContext()).toThrow('integrity');
    });
    it('preserves chat identity but replaces native provider metadata', async () => {
        const { context, path } = await setup();
        vi.stubEnv('HAPPY_PROVIDER_CONTEXT_PATH', path);
        const session = { suppressNextArchiveSignal: vi.fn(), skipExistingMessages: vi.fn(), updateMetadata: vi.fn(), rpcHandlerManager: { registerHandler: vi.fn() } };
        context.initializeProviderReconnect(session as unknown as ApiSessionClient, { flavor: 'codex', path: '/project' } as Metadata);
        expect(session.skipExistingMessages).toHaveBeenCalledWith(125);
        const merged = session.updateMetadata.mock.calls[0][0]({ flavor: 'claude', claudeSessionId: 'old-native', modelMode: 'old-model' });
        expect(merged).toMatchObject({ flavor: 'codex', isSideChat: true, parentSessionId: 'parent', summary: { text: 'Persistent title' } });
        expect(merged).not.toHaveProperty('claudeSessionId');
        expect(merged).not.toHaveProperty('modelMode');
        expect(session.rpcHandlerManager.registerHandler).toHaveBeenCalledWith('provider-context-ready', expect.any(Function));
    });
    it('does not replay the entire post-switch history during a normal native resume', async () => {
        const { context } = await setup();
        const session = { suppressNextArchiveSignal: vi.fn(), skipExistingMessages: vi.fn(), updateMetadata: vi.fn(), rpcHandlerManager: { registerHandler: vi.fn() } };
        context.initializeProviderReconnect(session as unknown as ApiSessionClient, {} as Metadata);
        expect(session.skipExistingMessages).toHaveBeenCalledWith(undefined);
    });
});
