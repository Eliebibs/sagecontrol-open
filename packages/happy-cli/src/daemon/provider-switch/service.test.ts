import { afterEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AgentCard } from '@slopus/happy-wire';
import type { TrackedSession } from '../types';
import { ProviderSwitchService, type SwitchDeps } from './service';

vi.mock('./attachments', () => ({ materializeHistoryAttachments: async () => '' }));

const mocks = vi.hoisted(() => ({ read: vi.fn(), snapshot: vi.fn(), prepare: vi.fn(), path: '' }));
vi.mock('./history', () => ({ historyReader: () => mocks, serializeHistory: (events: unknown[]) => events.map((e) => JSON.stringify(e)).join('\n') }));
vi.mock('./prepare-context', () => ({ prepareContext: (...args: unknown[]) => mocks.prepare(...args) }));
vi.mock('./context', () => ({ createContextDirectory: () => mocks.path, writeContext: (path: string, value: unknown) => writeFileSync(path, JSON.stringify(value)) }));

const dirs: string[] = [];
afterEach(() => { dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })); vi.clearAllMocks(); });

function harness() {
    const dir = mkdtempSync(join(tmpdir(), 'provider-switch-test-'));
    dirs.push(dir); mocks.path = join(dir, 'context.json');
    let owner: TrackedSession = { startedBy: 'daemon', pid: 100, happySessionId: 'chat', encryption: {
        encryptionKey: new Uint8Array(32), encryptionVariant: 'dataKey', seq: 0, metadataVersion: 1, agentStateVersion: 1,
    } };
    const live = new Set([100]);
    const card = { name: 'Same agent', charter: 'Original mission', digest: 'Pending work' } as AgentCard;
    mocks.snapshot.mockResolvedValue({ metadata: { path: dir, flavor: 'claude', claudeSessionId: 'native-claude' }, metadataVersion: 3, agentStateVersion: 2, seq: 9 });
    mocks.read.mockReset().mockResolvedValueOnce([{ seq: 8, body: { role: 'user', content: 'old' } }]).mockResolvedValue([]);
    mocks.prepare.mockResolvedValue({ context: 'Complete historical context', compacted: false });
    const deps: SwitchDeps = {
        token: 'test', environment: {}, find: () => owner, card: () => card,
        alive: (pid) => live.has(pid),
        stop: vi.fn(() => { live.delete(owner.pid); return true; }),
        spawn: vi.fn(async ({ env }) => {
            owner = { ...owner, pid: owner.pid + 1 }; live.add(owner.pid);
            if (env.HAPPY_PROVIDER_CONTEXT_PATH) {
                const context = JSON.parse(readFileSync(mocks.path, 'utf8'));
                writeFileSync(`${mocks.path}.ready`, JSON.stringify({ digest: context.digest, pid: owner.pid }));
            }
            return { type: 'success' as const, sessionId: 'chat' };
        }),
        commit: vi.fn(), summarize: vi.fn(),
    };
    return { deps, service: new ProviderSwitchService(deps) };
}

async function settle(service: ProviderSwitchService) {
    await vi.waitFor(() => expect(['ready', 'failed']).toContain(service.status('chat').state));
    return service.status('chat');
}

describe('provider switch transaction', () => {
    it('retains the chat and agent and commits only after context acknowledgement', async () => {
        const { deps, service } = harness();
        const first = service.start('chat', 'codex');
        expect(service.start('chat', 'codex').id).toBe(first.id);
        expect((await settle(service)).state).toBe('ready');
        expect(deps.spawn).toHaveBeenCalledOnce();
        expect(vi.mocked(deps.spawn).mock.calls[0][0].env.HAPPY_RECONNECT_SESSION_ID).toBe('chat');
        expect(deps.commit).toHaveBeenCalledWith('chat', 'codex');
        expect(JSON.parse(readFileSync(mocks.path, 'utf8')).throughSeq).toBe(8);
    });

    it('does not stop the old runtime when preparation fails', async () => {
        const { deps, service } = harness();
        mocks.prepare.mockRejectedValueOnce(new Error('summary unavailable'));
        service.start('chat', 'codex');
        expect((await settle(service)).error).toContain('summary unavailable');
        expect(deps.stop).not.toHaveBeenCalled();
        expect(deps.spawn).not.toHaveBeenCalled();
    });

    it('restores the original native runtime when destination startup fails', async () => {
        const { deps, service } = harness();
        vi.mocked(deps.spawn).mockResolvedValueOnce({ type: 'error', errorMessage: 'codex unavailable' });
        service.start('chat', 'codex');
        expect((await settle(service)).state).toBe('failed');
        expect(vi.mocked(deps.spawn).mock.calls[1][0].args).toContain('native-claude');
        expect(deps.commit).not.toHaveBeenCalled();
    });

    it('does not skip new user messages arriving during shutdown', async () => {
        const { service } = harness();
        mocks.read.mockReset()
            .mockResolvedValueOnce([{ seq: 8, body: { role: 'assistant' } }])
            .mockResolvedValueOnce([])
            .mockResolvedValueOnce([{ seq: 9, body: { role: 'user', content: 'new work' } }]);
        service.start('chat', 'codex');
        await settle(service);
        const context = JSON.parse(readFileSync(mocks.path, 'utf8'));
        expect(context.throughSeq).toBe(8);
        expect(context.context).not.toContain('new work');
        expect(readFileSync(context.archivePath, 'utf8')).toContain('new work');
    });

    it('rejects history changes during preparation before stopping anything', async () => {
        const { deps, service } = harness();
        mocks.read.mockReset().mockResolvedValueOnce([]).mockResolvedValueOnce([{ seq: 1, body: { role: 'user' } }]);
        service.start('chat', 'codex');
        expect((await settle(service)).error).toContain('Conversation changed');
        expect(deps.stop).not.toHaveBeenCalled();
    });
});
