import { describe, expect, it } from 'vitest';
import { DictationService } from './dictationService';
import { normalizeTranscript, wavHeader } from './whisperRunner';

const b64 = (n: number) => Buffer.alloc(n).toString('base64');

describe('DictationService', () => {
    it('start / chunk / stop returns the latest transcript and frees the buffer', async () => {
        let calls = 0;
        const svc = new DictationService({ transcribe: async (audio) => ({ ok: true, text: `heard ${audio.length}`, ms: 1 }) });
        expect(await svc.handle({ op: 'start', id: 'a' })).toEqual({ ok: true, text: '', final: false });
        calls++;
        expect(await svc.handle({ op: 'chunk', id: 'a', seq: 0, audio: b64(100), format: 'pcm16' })).toEqual({ ok: true, text: 'heard 100', final: false });
        expect(await svc.handle({ op: 'chunk', id: 'a', seq: 1, audio: b64(100), format: 'pcm16' })).toEqual({ ok: true, text: 'heard 200', final: false });
        expect(await svc.handle({ op: 'stop', id: 'a' })).toEqual({ ok: true, text: 'heard 200', final: true });
        expect((await svc.handle({ op: 'chunk', id: 'a', seq: 2, audio: b64(2), format: 'pcm16' })).ok).toBe(false);
        expect(calls).toBe(1);
    });

    it('skips a second inference while one is running', async () => {
        let release!: () => void;
        let runs = 0;
        const gate = new Promise<void>((r) => { release = r; });
        const svc = new DictationService({ transcribe: async () => { runs++; await gate; return { ok: true, text: 'x', ms: 1 }; } });
        await svc.handle({ op: 'start', id: 'a' });
        const first = svc.handle({ op: 'chunk', id: 'a', seq: 0, audio: b64(10), format: 'pcm16' });
        const second = await svc.handle({ op: 'chunk', id: 'a', seq: 1, audio: b64(10), format: 'pcm16' });
        expect(second).toEqual({ ok: true, text: '', final: false });
        expect(runs).toBe(1);
        release();
        await first;
    });

    it('rejects malformed input and surfaces whisper failures', async () => {
        const svc = new DictationService({ transcribe: async () => ({ ok: false, code: 'whisper-missing', error: 'no' }) });
        expect(await svc.handle({ op: 'chunk', id: 'a b', seq: 0 })).toMatchObject({ ok: false, code: 'bad-request' });
        await svc.handle({ op: 'start', id: 'a' });
        expect(await svc.handle({ op: 'chunk', id: 'a', seq: 0, audio: b64(10), format: 'pcm16' })).toMatchObject({ ok: false, code: 'whisper-missing' });
    });
});

describe('whisperRunner helpers', () => {
    it('strips non-speech sentinels but keeps words', () => {
        expect(normalizeTranscript(' [BLANK_AUDIO]\n')).toBe('');
        expect(normalizeTranscript(' And so my\n fellow Americans. ')).toBe('And so my fellow Americans.');
    });
    it('writes a 44-byte 16 kHz mono header', () => {
        const h = wavHeader(32_000);
        expect(h.length).toBe(44);
        expect(h.readUInt32LE(24)).toBe(16_000);
        expect(h.readUInt32LE(40)).toBe(32_000);
    });
});
