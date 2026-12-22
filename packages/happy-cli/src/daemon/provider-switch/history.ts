import axios from 'axios';
import { decodeBase64, decrypt } from '@/api/encryption';
import { configuration } from '@/configuration';
import type { Metadata } from '@/api/types';
import type { SessionEncryption } from '../loops/inject';

export type HistoryEvent = { seq: number; body: unknown };
export type SessionSnapshot = { metadata: Metadata; metadataVersion: number; agentStateVersion: number; seq: number };

export function historyReader(token: string, sessionId: string, encryption: SessionEncryption) {
    const headers = { Authorization: `Bearer ${token}` };
    function decode(value: string): unknown {
        const result = decrypt(encryption.encryptionKey, encryption.encryptionVariant, decodeBase64(value));
        if (result === null || result === undefined) throw new Error('History could not be decrypted; handoff cancelled');
        return result;
    }
    return {
        async snapshot(): Promise<SessionSnapshot> {
            let cursor: string | undefined;
            do {
                const { data } = await axios.get(`${configuration.serverUrl}/v2/sessions`, {
                    headers, params: { limit: 200, cursor }, timeout: 30_000,
                });
                const row = data.sessions.find((s: { id: string }) => s.id === sessionId);
                if (row) return { ...row, metadata: decode(row.metadata) as Metadata };
                cursor = data.nextCursor ?? undefined;
            } while (cursor);
            throw new Error('Conversation is no longer available on the relay');
        },
        async read(afterSeq = 0): Promise<HistoryEvent[]> {
            const events: HistoryEvent[] = [];
            let cursor = afterSeq;
            while (true) {
                const { data } = await axios.get(`${configuration.serverUrl}/v3/sessions/${encodeURIComponent(sessionId)}/messages`, {
                    headers, params: { after_seq: cursor, limit: 100 }, timeout: 30_000,
                });
                const page = data.messages as Array<{ seq: number; content: { t: string; c: string } }>;
                for (const row of page) {
                    if (row.seq <= cursor) throw new Error('History pagination did not advance');
                    if (row.content.t !== 'encrypted') throw new Error('Unsupported history encoding; refusing partial handoff');
                    events.push({ seq: row.seq, body: decode(row.content.c) });
                    cursor = row.seq;
                }
                if (!data.hasMore) return events;
                if (!page.length) throw new Error('Incomplete history page; handoff cancelled');
            }
        },
    };
}

export function serializeHistory(events: HistoryEvent[]): string {
    return events.map((event) => JSON.stringify(event)).join('\n');
}
