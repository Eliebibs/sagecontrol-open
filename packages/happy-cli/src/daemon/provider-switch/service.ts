import { materializeHistoryAttachments } from './attachments';
import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { AgentCard } from '@slopus/happy-wire';
import type { SpawnSessionResult } from '@/modules/common/registerCommonHandlers';
import type { TrackedSession } from '../types';
import { buildSessionChildEnvironment } from '../sessionEnvironment';
import { encodeBase64 } from '@/api/encryption';
import { buildResumeLaunch } from '@/resume/handleResumeCommand';
import { FileEventMessageSchema } from '@/api/types';
import { historyReader, serializeHistory, type SessionSnapshot } from './history';
import { createContextDirectory, writeContext, type ProviderContext } from './context';
import { prepareContext } from './prepare-context';
import { contextFits } from './token-budget';

export type SwitchStatus = { ok: boolean; id?: string; state?: 'preparing' | 'starting' | 'ready' | 'failed'; sessionId?: string; digest?: string; compacted?: boolean; error?: string };
export type SwitchDeps = {
    token: string;
    environment: NodeJS.ProcessEnv;
    find: (sessionId: string) => TrackedSession | undefined;
    card: (sessionId: string) => AgentCard | undefined;
    stop: (sessionId: string) => boolean;
    alive: (pid: number) => boolean;
    spawn: (options: { args: string[]; cwd: string; env: NodeJS.ProcessEnv }) => Promise<SpawnSessionResult>;
    commit: (sessionId: string, provider: 'claude' | 'codex') => void;
    summarize: (prompt: string) => Promise<string | null>;
    setTransitioning?: (sessionId: string, transitioning: boolean) => void;
};

export class ProviderSwitchService {
    private jobs = new Map<string, SwitchStatus>();
    constructor(private deps: SwitchDeps) {}

    status(sessionId: string): SwitchStatus {
        return this.jobs.get(sessionId) ?? { ok: false, error: 'No provider switch is pending' };
    }

    start(sessionId: string, provider: 'claude' | 'codex'): SwitchStatus {
        const current = this.jobs.get(sessionId);
        if (current && (current.state === 'preparing' || current.state === 'starting')) return current;
        const status: SwitchStatus = { ok: true, id: randomUUID(), sessionId, state: 'preparing' };
        this.jobs.set(sessionId, status);
        this.deps.setTransitioning?.(sessionId, true);
        void this.execute(sessionId, provider, status).catch((error) => {
            Object.assign(status, { ok: false, state: 'failed', error: error instanceof Error ? error.message : String(error) });
        }).finally(() => this.deps.setTransitioning?.(sessionId, false));
        return status;
    }

    private async waitStopped(pid: number): Promise<void> {
        const deadline = Date.now() + 15_000;
        while (this.deps.alive(pid)) {
            if (Date.now() > deadline) throw new Error('Original runtime has not stopped; refusing two owners of one chat');
            await new Promise((resolve) => setTimeout(resolve, 100));
        }
    }

    private async execute(sessionId: string, provider: 'claude' | 'codex', status: SwitchStatus): Promise<void> {
        const tracked = this.deps.find(sessionId);
        const card = this.deps.card(sessionId);
        if (!tracked?.encryption || !card) throw new Error('Session encryption or persistent agent card is unavailable');
        const reader = historyReader(this.deps.token, sessionId, tracked.encryption);
        const original = await reader.snapshot();
        if (original.metadata.flavor === provider) {
            Object.assign(status, { state: 'ready' });
            return;
        }
        if (!['claude', 'codex'].includes(original.metadata.flavor ?? 'claude')) throw new Error('Seamless switching currently supports Claude and Codex');
        const path = createContextDirectory(sessionId);
        const archivePath = join(dirname(path), `${status.id}.jsonl`);
        const previousContext = existsSync(path) ? readFileSync(path, 'utf8') : null;
        const events = await reader.read();
        const hasNativeId = original.metadata.flavor === 'codex' ? !!original.metadata.codexThreadId : !!original.metadata.claudeSessionId;
        const canStartFresh = previousContext !== null || !events.some((event) => (event.body as { role?: string })?.role === 'user');
        const rollback = !hasNativeId && canStartFresh
            ? { cwd: original.metadata.path, args: [original.metadata.flavor ?? 'claude', '--started-by', 'daemon', '--happy-starting-mode', 'remote'] }
            : buildResumeLaunch({ id: sessionId, active: true, metadata: original.metadata }, { startedBy: 'daemon', claudeStartingMode: 'remote' });
        const attachments = await materializeHistoryAttachments({ events, sessionId, token: this.deps.token, encryption: tracked.encryption });
        let archive = serializeHistory(events);
        writeFileSync(archivePath, archive, { mode: 0o600 });
        const prepared = await prepareContext({ archive, archivePath, card, provider, summarize: this.deps.summarize });
        if (attachments) {
            const indexPath = `${archivePath}.attachments.jsonl`;
            writeFileSync(indexPath, attachments, { mode: 0o600 });
            prepared.context += `\n\nHistorical attachments: ${indexPath}. Read this index for local paths to all prior images and documents.`;
        }
        const tail = await reader.read(events.at(-1)?.seq ?? 0);
        if (tail.length) throw new Error('Conversation changed during preparation. Retry switching when the current turn finishes.');

        const reconnectEnv = (snapshot: SessionSnapshot, extra: NodeJS.ProcessEnv = {}) => buildSessionChildEnvironment(this.deps.environment, {
            HAPPY_RECONNECT_SESSION_ID: sessionId,
            HAPPY_RECONNECT_ENCRYPTION_KEY: encodeBase64(tracked.encryption!.encryptionKey),
            HAPPY_RECONNECT_ENCRYPTION_VARIANT: tracked.encryption!.encryptionVariant,
            HAPPY_RECONNECT_SEQ: String(snapshot.seq),
            HAPPY_RECONNECT_METADATA_VERSION: String(snapshot.metadataVersion),
            HAPPY_RECONNECT_AGENT_STATE_VERSION: String(snapshot.agentStateVersion),
            ...extra,
        });
        let stopped = false;
        try {
            status.state = 'starting';
            if (this.deps.alive(tracked.pid)) {
                if (!this.deps.stop(sessionId)) throw new Error('Could not safely stop the current runtime');
                stopped = true;
                await this.waitStopped(tracked.pid);
            } else stopped = true;
            const finalTail = await reader.read(events.at(-1)?.seq ?? 0);
            const firstUser = finalTail.findIndex((event) => (event.body as { role?: string })?.role === 'user' || FileEventMessageSchema.safeParse(event.body).success);
            const historyTail = firstUser < 0 ? finalTail : finalTail.slice(0, firstUser);
            if (finalTail.length) {
                archive += '\n' + serializeHistory(finalTail);
                writeFileSync(archivePath, archive, { mode: 0o600 });
            }
            const snapshot = await reader.snapshot();
            const contextText = prepared.context + (historyTail.length ? `\n\nFinal shutdown events:\n${serializeHistory(historyTail)}` : '');
            if (!contextFits(contextText, provider)) throw new Error('Final context exceeded the destination budget; restoring original runtime');
            const context: ProviderContext = {
                version: 1, sessionId, provider,
                throughSeq: historyTail.at(-1)?.seq ?? events.at(-1)?.seq ?? 0,
                context: contextText,
                digest: createHash('sha256').update(contextText).digest('hex'),
                archivePath, metadata: original.metadata,
            };
            writeContext(path, context);
            const args = [provider, '--started-by', 'daemon'];
            if (provider === 'claude') args.push('--happy-starting-mode', 'remote');
            const pickedMode = (original.metadata as { permissionMode?: string }).permissionMode;
            const sharedModes = ['default', 'read-only', 'safe-yolo', 'yolo'];
            const permissionMode = pickedMode === 'bypassPermissions' ? 'yolo'
                : pickedMode && sharedModes.includes(pickedMode) ? pickedMode
                : original.metadata.dangerouslySkipPermissions ? 'yolo' : 'default';
            args.push('--permission-mode', permissionMode);
            const result = await this.deps.spawn({ args, cwd: original.metadata.path, env: reconnectEnv(snapshot, { HAPPY_PROVIDER_CONTEXT_PATH: path }) });
            if (result.type !== 'success' || result.sessionId !== sessionId) throw new Error(result.type === 'error' ? result.errorMessage : 'Destination did not reconnect to the same conversation');
            const deadline = Date.now() + 15_000;
            while (true) {
                const receipt = existsSync(`${path}.ready`) ? JSON.parse(readFileSync(`${path}.ready`, 'utf8')) : null;
                const owner = this.deps.find(sessionId);
                if (receipt?.digest === context.digest && receipt.pid === owner?.pid && this.deps.alive(receipt.pid)) break;
                if (Date.now() > deadline) throw new Error('Destination did not acknowledge loading its context');
                await new Promise((resolve) => setTimeout(resolve, 100));
            }
            this.deps.commit(sessionId, provider);
            Object.assign(status, { state: 'ready', digest: context.digest, compacted: prepared.compacted });
        } catch (error) {
            if (stopped) {
                const destination = this.deps.find(sessionId);
                if (destination && this.deps.alive(destination.pid)) {
                    if (!this.deps.stop(sessionId)) throw new Error('Switch failed and destination could not be stopped safely');
                    await this.waitStopped(destination.pid);
                }
                if (previousContext !== null) writeFileSync(path, previousContext, { mode: 0o600 });
                else if (existsSync(path)) unlinkSync(path);
                const result = await this.deps.spawn({ ...rollback, env: reconnectEnv(await reader.snapshot(), {
                    HAPPY_RECONNECT_AFTER_SEQ: String(events.at(-1)?.seq ?? 0),
                }) });
                if (result.type !== 'success') throw new Error(`Switch failed; original runtime restart also failed: ${result.type === 'error' ? result.errorMessage : result.type}`);
            }
            throw error;
        }
    }
}
