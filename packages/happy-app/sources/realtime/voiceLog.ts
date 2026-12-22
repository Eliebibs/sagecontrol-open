export type VoiceLogEntry = {
    at: number;
    kind: 'session' | 'tool' | 'context' | 'prompt' | 'event' | 'error';
    label: string;
    detail?: string;
    durationMs?: number;
};

const CAP = 500;
const entries: VoiceLogEntry[] = [];
const subscribers = new Set<(e: VoiceLogEntry) => void>();

function push(entry: VoiceLogEntry): void {
    entries.push(entry);
    if (entries.length > CAP) entries.splice(0, entries.length - CAP);
    const detail = entry.detail ? ` ${entry.detail}` : '';
    const dur = entry.durationMs !== undefined ? ` (${entry.durationMs}ms)` : '';
    console.log(`🎙️ [voice:${entry.kind}] ${entry.label}${dur}${detail}`);
    for (const fn of subscribers) {
        try { fn(entry); } catch {  }
    }
}

function clip(value: unknown, max = 600): string {
    let s: string;
    try { s = typeof value === 'string' ? value : JSON.stringify(value); } catch { s = String(value); }
    return s.length > max ? s.slice(0, max) + '…' : s;
}

export const voiceLog = {
    session(label: string, detail?: unknown): void {
        push({ at: Date.now(), kind: 'session', label, detail: detail === undefined ? undefined : clip(detail) });
    },
    event(label: string, detail?: unknown): void {
        push({ at: Date.now(), kind: 'event', label, detail: detail === undefined ? undefined : clip(detail) });
    },
    context(label: string, detail?: unknown): void {
        push({ at: Date.now(), kind: 'context', label, detail: detail === undefined ? undefined : clip(detail) });
    },
    prompt(label: string, detail?: unknown): void {
        push({ at: Date.now(), kind: 'prompt', label, detail: detail === undefined ? undefined : clip(detail) });
    },
    error(label: string, detail?: unknown): void {
        push({ at: Date.now(), kind: 'error', label, detail: detail === undefined ? undefined : clip(detail) });
    },
    tool(name: string, args: unknown, result: string, durationMs: number): void {
        push({
            at: Date.now(),
            kind: result.startsWith('error') ? 'error' : 'tool',
            label: name,
            detail: `args=${clip(args, 300)} → ${clip(result, 400)}`,
            durationMs,
        });
    },
    all(): VoiceLogEntry[] { return [...entries]; },
    dump(): string {
        return entries
            .map((e) => `${new Date(e.at).toISOString()} [${e.kind}] ${e.label}${e.durationMs !== undefined ? ` (${e.durationMs}ms)` : ''}${e.detail ? ` ${e.detail}` : ''}`)
            .join('\n');
    },
    subscribe(fn: (e: VoiceLogEntry) => void): () => void {
        subscribers.add(fn);
        return () => subscribers.delete(fn);
    },
    clear(): void { entries.length = 0; },
};

export function registerVoiceTextInjector(fn: (text: string) => string): void {
    (globalThis as any).__sageVoiceSay = (text: string) => {
        voiceLog.event('dev text inject', text);
        return fn(text);
    };
}

declare global {
    // eslint-disable-next-line no-var
    var __sageVoiceLog: typeof voiceLog | undefined;
}
if (typeof globalThis !== 'undefined') {
    globalThis.__sageVoiceLog = voiceLog;
}
