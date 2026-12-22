export type DictationFormat = 'pcm16' | 'webm' | 'ogg' | 'mp4';

export const PCM_BYTES_PER_SECOND = 32_000;
export const MAX_DICTATION_SECONDS = 120;
export const MAX_PCM_BYTES = MAX_DICTATION_SECONDS * PCM_BYTES_PER_SECOND;
export const MAX_ENCODED_BYTES = 8 * 1024 * 1024;
export const MAX_CHUNK_BYTES = 1024 * 1024;
export const MAX_ACTIVE_SESSIONS = 4;
export const SESSION_IDLE_MS = 5 * 60_000;

export interface DictationSession {
    readonly id: string;
    format: DictationFormat | null;
    chunks: Buffer[];
    bytes: number;
    lastSeq: number;
    inferredBytes: number;
    busy: boolean;
    text: string;
    lastTouched: number;
}

export type DictationRefusal = 'unknown-id' | 'too-many-sessions' | 'out-of-order' | 'format-changed' | 'buffer-full' | 'chunk-too-large';

export type AppendResult =
    | { ok: true; session: DictationSession; capped: boolean }
    | { ok: false; code: DictationRefusal };

export class DictationStore {
    private readonly sessions = new Map<string, DictationSession>();

    get size(): number { return this.sessions.size; }
    get(id: string): DictationSession | undefined { return this.sessions.get(id); }

    start(id: string, now: number): { ok: true; session: DictationSession } | { ok: false; code: DictationRefusal } {
        this.sweep(now);
        const existing = this.sessions.get(id);
        if (existing) return { ok: true, session: existing };
        if (this.sessions.size >= MAX_ACTIVE_SESSIONS) return { ok: false, code: 'too-many-sessions' };
        const session: DictationSession = {
            id, format: null, chunks: [], bytes: 0, lastSeq: -1, inferredBytes: 0, busy: false, text: '', lastTouched: now,
        };
        this.sessions.set(id, session);
        return { ok: true, session };
    }

    append(id: string, seq: number, format: DictationFormat, audio: Buffer, now: number): AppendResult {
        const s = this.sessions.get(id);
        if (!s) return { ok: false, code: 'unknown-id' };
        if (audio.length > MAX_CHUNK_BYTES) return { ok: false, code: 'chunk-too-large' };
        if (seq <= s.lastSeq) return { ok: false, code: 'out-of-order' };
        if (s.format && s.format !== format) return { ok: false, code: 'format-changed' };
        const cap = format === 'pcm16' ? MAX_PCM_BYTES : MAX_ENCODED_BYTES;
        if (s.bytes >= cap) return { ok: false, code: 'buffer-full' };
        const room = cap - s.bytes;
        let take = Math.min(audio.length, room);
        if (format === 'pcm16') take -= take % 2;
        s.format = format;
        s.lastSeq = seq;
        s.lastTouched = now;
        if (take > 0) {
            s.chunks.push(take === audio.length ? audio : audio.subarray(0, take));
            s.bytes += take;
        }
        return { ok: true, session: s, capped: take < audio.length };
    }

    wantsInference(id: string): boolean {
        const s = this.sessions.get(id);
        return !!s && !s.busy && s.bytes > s.inferredBytes;
    }

    beginInference(id: string): { audio: Buffer; format: DictationFormat; bytes: number } | null {
        const s = this.sessions.get(id);
        if (!s || !s.format || !this.wantsInference(id)) return null;
        s.busy = true;
        return { audio: Buffer.concat(s.chunks), format: s.format, bytes: s.bytes };
    }

    finishInference(id: string, bytes: number, text: string | null): void {
        const s = this.sessions.get(id);
        if (!s) return;
        s.busy = false;
        s.inferredBytes = bytes;
        if (text !== null) s.text = text;
    }

    release(id: string): void { this.sessions.delete(id); }

    sweep(now: number): string[] {
        const dropped: string[] = [];
        for (const [id, s] of this.sessions) {
            if (!s.busy && now - s.lastTouched > SESSION_IDLE_MS) { this.sessions.delete(id); dropped.push(id); }
        }
        return dropped;
    }
}
