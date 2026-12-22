import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { configuration } from '@/configuration';
import type { Metadata } from '@/api/types';
import type { ApiSessionClient } from '@/api/apiSession';

export type ProviderContext = {
    version: 1;
    sessionId: string;
    provider: 'claude' | 'codex';
    throughSeq: number;
    context: string;
    digest: string;
    archivePath: string;
    metadata: Metadata;
};

export function contextPath(sessionId: string): string {
    return join(configuration.happyHomeDir, 'provider-context', createHash('sha256').update(sessionId).digest('hex'), 'context.json');
}

export function writeContext(path: string, context: ProviderContext): void {
    writeFileSync(`${path}.tmp`, JSON.stringify(context), { mode: 0o600 });
    renameSync(`${path}.tmp`, path);
}

export function createContextDirectory(sessionId: string): string {
    const path = contextPath(sessionId);
    mkdirSync(join(path, '..'), { recursive: true, mode: 0o700 });
    return path;
}

let cached: ProviderContext | null | undefined;
export function readProviderContext(): ProviderContext | null {
    if (cached !== undefined) return cached;
    const sessionId = process.env.HAPPY_RECONNECT_SESSION_ID;
    if (!sessionId) return cached = null;
    const path = process.env.HAPPY_PROVIDER_CONTEXT_PATH ?? contextPath(sessionId);
    if (!existsSync(path)) {
        if (process.env.HAPPY_PROVIDER_CONTEXT_PATH) throw new Error('Provider context is missing; refusing an empty handoff');
        return cached = null;
    }
    const value = JSON.parse(readFileSync(path, 'utf8')) as ProviderContext;
    if (value.version !== 1 || value.sessionId !== sessionId || typeof value.context !== 'string'
        || !['claude', 'codex'].includes(value.provider) || !Number.isSafeInteger(value.throughSeq) || value.throughSeq < 0
        || typeof value.archivePath !== 'string' || !value.metadata || typeof value.metadata !== 'object'
        || createHash('sha256').update(value.context).digest('hex') !== value.digest) {
        throw new Error('Provider context failed integrity validation');
    }
    return cached = value;
}

export function providerContextInstructions(): string | undefined {
    return readProviderContext()?.context;
}

export function reconnectProviderMetadata(fresh: Metadata): Metadata {
    const context = readProviderContext();
    if (!context) return fresh;
    return {
        ...fresh,
        summary: context.metadata.summary,
        parentSessionId: context.metadata.parentSessionId,
        forkedFromMessageId: context.metadata.forkedFromMessageId,
        isSideChat: context.metadata.isSideChat,
        providerContextDigest: context.digest,
    } as Metadata;
}

export function initializeProviderReconnect(session: ApiSessionClient, fresh: Metadata): void {
    const context = readProviderContext();
    session.suppressNextArchiveSignal();
    const after = process.env.HAPPY_RECONNECT_AFTER_SEQ;
    const cursor = after !== undefined ? Number(after)
        : process.env.HAPPY_PROVIDER_CONTEXT_PATH ? context?.throughSeq : undefined;
    if (cursor !== undefined && (!Number.isSafeInteger(cursor) || cursor < 0)) throw new Error('Invalid handoff history cursor');
    session.skipExistingMessages(cursor);
    session.updateMetadata((meta) => ({
        ...(process.env.HAPPY_PROVIDER_CONTEXT_PATH ? reconnectProviderMetadata(fresh) : meta),
        lifecycleState: 'running', archivedBy: undefined,
    }));
    if (context) {
        session.rpcHandlerManager.registerHandler('provider-context-ready', async () => ({
            digest: context.digest, provider: context.provider, throughSeq: context.throughSeq,
        }));
        if (process.env.HAPPY_PROVIDER_CONTEXT_PATH) {
            const receiptPath = `${contextPath(context.sessionId)}.ready`;
            writeFileSync(`${receiptPath}.tmp`, JSON.stringify({ digest: context.digest, pid: process.pid }), { mode: 0o600 });
            renameSync(`${receiptPath}.tmp`, receiptPath);
        }
    }
}
