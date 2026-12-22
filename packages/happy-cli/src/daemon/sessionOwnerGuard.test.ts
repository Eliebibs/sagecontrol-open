import { describe, it, expect, afterEach } from 'vitest';

import { encodeBase64 } from '@/api/encryption';
import type { Metadata } from '@/api/types';

import { startDaemonControlServer } from './controlServer';
import type { SessionEncryptionData, SessionWebhookRejection } from './types';

const OWNER_PID = 4242;
const CLAIMANT_PID = 5353;

function metadata(hostPid: number): Metadata {
    return {
        path: '/repo',
        host: 'mac-mini',
        homeDir: '/Users/dev',
        happyHomeDir: '/Users/dev/.sagecontrol',
        happyLibDir: '/repo/packages/happy-cli',
        happyToolsDir: '/repo/packages/happy-cli/tools/unpacked',
        hostPid,
        startedBy: 'daemon',
    } as Metadata;
}

function stubDeps(
    onHappySessionWebhook: (
        sessionId: string,
        metadata: Metadata,
        encryption?: SessionEncryptionData,
    ) => SessionWebhookRejection | undefined,
) {
    return {
        getChildren: () => [],
        stopSession: () => false,
      respawnSession: async () => ({ ok: true }),
        spawnSession: async () => ({ type: 'error', error: 'stub' }) as any,
        requestShutdown: () => { },
        onHappySessionWebhook,
        loopScheduler: {} as any,
        agentManager: {} as any,
        browserService: {} as any,
        notifyAllDevices: () => { },
    };
}

async function postSessionStarted(port: number, hostPid: number) {
    const response = await fetch(`http://127.0.0.1:${port}/session-started`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            sessionId: 'session-under-test',
            metadata: metadata(hostPid),
            encryption: {
                encryptionKey: encodeBase64(new Uint8Array([1, 2, 3, 4])),
                encryptionVariant: 'legacy',
                seq: 1,
                metadataVersion: 1,
                agentStateVersion: 1,
            },
        }),
    });
    return response.json() as Promise<Record<string, unknown>>;
}

describe('duplicate session guard over /session-started', () => {
    let stop: (() => Promise<void>) | null = null;

    afterEach(async () => {
        if (stop) { await stop(); stop = null; }
    });

    it('tells a second claimant the session is owned, and by which PID', async () => {
        const server = await startDaemonControlServer(stubDeps(() => ({
            reason: 'session-already-owned',
            ownerPid: OWNER_PID,
            ownerStartToken: 'darwin:Thu Aug  6 13:59:37 2026',
        })));
        stop = server.stop;

        const body = await postSessionStarted(server.port, CLAIMANT_PID);

        expect(body.status).toBe('rejected');
        expect(body.reason).toBe('session-already-owned');
        expect(body.ownerPid).toBe(OWNER_PID);
    });

    it('accepts a session nobody owns', async () => {
        const server = await startDaemonControlServer(stubDeps(() => undefined));
        stop = server.stop;

        const body = await postSessionStarted(server.port, CLAIMANT_PID);

        expect(body.status).toBe('ok');
        expect(body.ownerPid).toBeUndefined();
    });

    it('passes the reporting PID through so the daemon can spot self-reports', async () => {
        const seen: number[] = [];
        const server = await startDaemonControlServer(stubDeps((_id, meta) => {
            seen.push(meta.hostPid!);
            return undefined;
        }));
        stop = server.stop;

        await postSessionStarted(server.port, OWNER_PID);

        expect(seen).toEqual([OWNER_PID]);
    });
});
