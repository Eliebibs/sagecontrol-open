import * as z from 'zod';
import { DictationStore, type DictationRefusal } from './dictationBuffer';
import { transcribe, type WhisperFailure } from './whisperRunner';

export const DICTATION_RPC_METHOD = 'dictation';

const Id = z.string().min(1).max(64).regex(/^[A-Za-z0-9_-]+$/);
const DictationParams = z.discriminatedUnion('op', [
    z.object({ op: z.literal('start'), id: Id }),
    z.object({
        op: z.literal('chunk'), id: Id, seq: z.number().int().min(0).max(1_000_000),
        audio: z.string().max(1_400_000), format: z.enum(['pcm16', 'webm', 'ogg', 'mp4']),
    }),
    z.object({ op: z.literal('stop'), id: Id }),
]);

export type DictationResult =
    | { ok: true; text: string; final: boolean }
    | { ok: false; code: DictationRefusal | WhisperFailure | 'bad-request'; error: string };

type Transcriber = typeof transcribe;

export class DictationService {
    private readonly store = new DictationStore();
    private readonly running = new Map<string, Promise<void>>();

    constructor(private readonly deps: { transcribe?: Transcriber; now?: () => number } = {}) {}

    private now(): number { return (this.deps.now ?? Date.now)(); }

    async handle(raw: unknown): Promise<DictationResult> {
        const parsed = DictationParams.safeParse(raw);
        if (!parsed.success) return { ok: false, code: 'bad-request', error: 'invalid dictation request' };
        const p = parsed.data;
        try {
            if (p.op === 'start') {
                const r = this.store.start(p.id, this.now());
                return r.ok ? { ok: true, text: r.session.text, final: false } : { ok: false, code: r.code, error: r.code };
            }
            if (p.op === 'chunk') {
                const audio = Buffer.from(p.audio, 'base64');
                const r = this.store.append(p.id, p.seq, p.format, audio, this.now());
                if (!r.ok) return { ok: false, code: r.code, error: r.code };
                const failure = await this.infer(p.id,  true);
                if (failure) return failure;
                return { ok: true, text: this.store.get(p.id)?.text ?? '', final: false };
            }
            await this.running.get(p.id);
            const failure = await this.infer(p.id, true);
            const text = this.store.get(p.id)?.text ?? '';
            this.store.release(p.id);
            return failure ?? { ok: true, text, final: true };
        } catch (e) {
            return { ok: false, code: 'transcribe-failed', error: (e instanceof Error ? e.message : String(e)).slice(0, 200) };
        }
    }

    private async infer(id: string, wait: boolean): Promise<DictationResult | null> {
        const snap = this.store.beginInference(id);
        if (!snap) return null;
        const run = (this.deps.transcribe ?? transcribe)(snap.audio, snap.format);
        const settled = run.then((r) => {
            this.store.finishInference(id, snap.bytes, r.ok ? r.text : null);
            return r;
        });
        const marker = settled.then(() => undefined, () => undefined).finally(() => {
            if (this.running.get(id) === marker) this.running.delete(id);
        });
        this.running.set(id, marker);
        if (!wait) return null;
        const r = await settled;
        return r.ok ? null : { ok: false, code: r.code, error: r.error };
    }
}
