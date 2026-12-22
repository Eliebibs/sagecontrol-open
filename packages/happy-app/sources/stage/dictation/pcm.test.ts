import { describe, expect, it } from 'vitest';
import { Downsampler, blockLevel, concatPcm, pcmToBase64 } from './pcm';

describe('Downsampler', () => {
    it('48k -> 16k yields a third as many samples, across block boundaries', () => {
        const d = new Downsampler(48_000);
        const a = d.push(new Float32Array(100).fill(0.5));
        const b = d.push(new Float32Array(98).fill(0.5));
        expect(a.length + b.length).toBe(66);
        expect(a[0]).toBe(Math.round(0.5 * 0x7fff));
    });
    it('passes 16k through 1:1 and clamps', () => {
        const out = new Downsampler(16_000).push(Float32Array.of(2, -2, 0));
        expect(Array.from(out)).toEqual([0x7fff, -0x8000, 0]);
    });
});

describe('helpers', () => {
    it('level is 0 for silence and saturates at 1', () => {
        expect(blockLevel(new Float32Array(10))).toBe(0);
        expect(blockLevel(new Float32Array(10).fill(0.9))).toBe(1);
    });
    it('concatenates', () => {
        expect(Array.from(concatPcm([Int16Array.of(1, 2), Int16Array.of(3)]))).toEqual([1, 2, 3]);
    });
    it('base64 matches Buffer', () => {
        for (const n of [0, 1, 2, 3, 5]) {
            const pcm = Int16Array.from({ length: n }, (_, i) => (i * 7919) - 12000);
            expect(pcmToBase64(pcm)).toBe(Buffer.from(pcm.buffer).toString('base64'));
        }
    });
});
