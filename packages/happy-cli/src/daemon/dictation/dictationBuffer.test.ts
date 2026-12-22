import { describe, expect, it } from 'vitest';
import { DictationStore, MAX_ACTIVE_SESSIONS, MAX_PCM_BYTES, SESSION_IDLE_MS } from './dictationBuffer';

const pcm = (n: number) => Buffer.alloc(n);

describe('DictationStore', () => {
    it('refuses chunks for unknown ids and out-of-order seq', () => {
        const s = new DictationStore();
        expect(s.append('a', 0, 'pcm16', pcm(4), 0)).toEqual({ ok: false, code: 'unknown-id' });
        s.start('a', 0);
        expect(s.append('a', 0, 'pcm16', pcm(4), 0).ok).toBe(true);
        expect(s.append('a', 0, 'pcm16', pcm(4), 0)).toEqual({ ok: false, code: 'out-of-order' });
        expect(s.append('a', 2, 'pcm16', pcm(4), 0).ok).toBe(true);
    });

    it('pins the format after the first chunk', () => {
        const s = new DictationStore();
        s.start('a', 0);
        s.append('a', 0, 'pcm16', pcm(4), 0);
        expect(s.append('a', 1, 'webm', pcm(4), 0)).toEqual({ ok: false, code: 'format-changed' });
    });

    it('caps the buffer at 120 s and keeps whole samples', () => {
        const s = new DictationStore();
        s.start('a', 0);
        s.append('a', 0, 'pcm16', pcm(1_000_000), 0);
        let seq = 1;
        while (s.get('a')!.bytes < MAX_PCM_BYTES - 1_000_000) s.append('a', seq++, 'pcm16', pcm(1_000_000), 0);
        const r = s.append('a', seq++, 'pcm16', pcm(1_000_000), 0);
        expect(r.ok && r.capped).toBe(true);
        expect(s.get('a')!.bytes).toBe(MAX_PCM_BYTES);
        expect(s.append('a', seq, 'pcm16', pcm(2), 0)).toEqual({ ok: false, code: 'buffer-full' });
    });

    it('allows one inference in flight per id and only when there is news', () => {
        const s = new DictationStore();
        s.start('a', 0);
        expect(s.beginInference('a')).toBeNull();
        s.append('a', 0, 'pcm16', pcm(100), 0);
        const snap = s.beginInference('a')!;
        expect(snap.bytes).toBe(100);
        s.append('a', 1, 'pcm16', pcm(100), 0);
        expect(s.beginInference('a')).toBeNull();
        s.finishInference('a', snap.bytes, 'hello');
        expect(s.get('a')!.text).toBe('hello');
        expect(s.wantsInference('a')).toBe(true);
        const next = s.beginInference('a')!;
        s.finishInference('a', next.bytes, null);
        expect(s.get('a')!.text).toBe('hello');
        expect(s.wantsInference('a')).toBe(false);
    });

    it('limits concurrent sessions and sweeps idle ones', () => {
        const s = new DictationStore();
        for (let i = 0; i < MAX_ACTIVE_SESSIONS; i++) expect(s.start(`s${i}`, 0).ok).toBe(true);
        expect(s.start('x', 1)).toEqual({ ok: false, code: 'too-many-sessions' });
        expect(s.start('x', SESSION_IDLE_MS + 1).ok).toBe(true);
        s.release('x');
        expect(s.get('x')).toBeUndefined();
    });
});
