import { describe, it, expect } from 'vitest';
import {
    deriveVoiceVisual,
    clamp01,
    rmsLevel,
    barsFromFrequencyData,
    smooth,
} from './voiceVisualState';

describe('deriveVoiceVisual', () => {
    it('is fully idle when disconnected — no pulse, no speaker', () => {
        const v = deriveVoiceVisual('disconnected', 'idle');
        expect(v).toEqual({
            isLive: false,
            isConnecting: false,
            isConnected: false,
            isError: false,
            pulseActive: false,
            activeSpeaker: null,
        });
    });

    it('pulses while connecting (session establishing)', () => {
        const v = deriveVoiceVisual('connecting', 'idle');
        expect(v.isLive).toBe(true);
        expect(v.isConnecting).toBe(true);
        expect(v.pulseActive).toBe(true);
        expect(v.activeSpeaker).toBe(null);
    });

    it('pulses while connected and reports the agent as speaker', () => {
        const v = deriveVoiceVisual('connected', 'agent-speaking');
        expect(v.isConnected).toBe(true);
        expect(v.pulseActive).toBe(true);
        expect(v.activeSpeaker).toBe('agent');
    });

    it('reports the user as speaker when connected + user-speaking', () => {
        expect(deriveVoiceVisual('connected', 'user-speaking').activeSpeaker).toBe('user');
    });

    it('never names a speaker unless connected', () => {
        expect(deriveVoiceVisual('connecting', 'agent-speaking').activeSpeaker).toBe(null);
    });

    it('is live but not pulsing on error (surfaces the state, no fake breath)', () => {
        const v = deriveVoiceVisual('error', 'idle');
        expect(v.isLive).toBe(true);
        expect(v.isError).toBe(true);
        expect(v.pulseActive).toBe(false);
    });
});

describe('clamp01', () => {
    it('clamps out-of-range and NaN', () => {
        expect(clamp01(-1)).toBe(0);
        expect(clamp01(2)).toBe(1);
        expect(clamp01(0.5)).toBe(0.5);
        expect(clamp01(NaN)).toBe(0);
    });
});

describe('rmsLevel', () => {
    it('is 0 for perfect silence (all samples at the 128 midpoint)', () => {
        expect(rmsLevel(new Uint8Array(64).fill(128))).toBe(0);
    });

    it('is 1 for a full-scale square wave (all samples at rail)', () => {
        expect(rmsLevel(new Uint8Array(64).fill(0))).toBeCloseTo(1, 5);
        expect(rmsLevel(new Uint8Array(64).fill(255)).valueOf()).toBeGreaterThan(0.99);
    });

    it('rises monotonically with amplitude', () => {
        const quiet = new Uint8Array([128, 140, 128, 116]);
        const loud = new Uint8Array([128, 200, 128, 56]);
        expect(rmsLevel(loud)).toBeGreaterThan(rmsLevel(quiet));
    });

    it('returns 0 for an empty buffer', () => {
        expect(rmsLevel(new Uint8Array(0))).toBe(0);
    });
});

describe('barsFromFrequencyData', () => {
    it('returns bandCount bars, each normalised into [0,1]', () => {
        const data = new Uint8Array(128).fill(255);
        const bars = barsFromFrequencyData(data, 5);
        expect(bars).toHaveLength(5);
        for (const b of bars) {
            expect(b).toBeGreaterThanOrEqual(0);
            expect(b).toBeLessThanOrEqual(1);
        }
        expect(bars.every((b) => b > 0.9)).toBe(true);
    });

    it('is all zeros for a silent spectrum', () => {
        const bars = barsFromFrequencyData(new Uint8Array(128).fill(0), 4);
        expect(bars).toEqual([0, 0, 0, 0]);
    });

    it('handles degenerate inputs without throwing', () => {
        expect(barsFromFrequencyData(new Uint8Array(0), 3)).toEqual([0, 0, 0]);
        expect(barsFromFrequencyData(new Uint8Array(16).fill(255), 0)).toEqual([]);
    });

    it('reflects real distribution — low bins loud, ignored highs stay quiet', () => {
        const data = new Uint8Array(100);
        for (let i = 0; i < 20; i++) data[i] = 255;
        const bars = barsFromFrequencyData(data, 5);
        expect(bars[0]).toBeGreaterThan(bars[4]);
    });
});

describe('smooth', () => {
    it('rises fast on attack and decays slow on release', () => {
        const up = smooth(0, 1, 0.6, 0.15);
        expect(up).toBeCloseTo(0.6, 5);
        const down = smooth(1, 0, 0.6, 0.15);
        expect(down).toBeCloseTo(0.85, 5);
    });

    it('is a no-op when already at target', () => {
        expect(smooth(0.4, 0.4)).toBeCloseTo(0.4, 5);
    });
});
