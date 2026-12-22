import { beforeEach, describe, expect, it } from 'vitest';
import {
    setVoiceLevels,
    resetVoiceLevels,
    readLevels,
    readBars,
    isVoiceLevelsActive,
} from './voiceAudioLevels';

describe('voiceAudioLevels', () => {
    beforeEach(() => resetVoiceLevels());

    it('starts inactive and flat', () => {
        expect(isVoiceLevelsActive()).toBe(false);
        expect(readLevels()).toEqual({ user: 0, agent: 0 });
        const bars = readBars(7);
        expect(bars.user.every((v) => v === 0)).toBe(true);
        expect(bars.agent.every((v) => v === 0)).toBe(true);
    });

    it('marks active once levels are pushed', () => {
        setVoiceLevels({ user: 0.5, agent: 0.2 });
        expect(isVoiceLevelsActive()).toBe(true);
        expect(readLevels()).toEqual({ user: 0.5, agent: 0.2 });
    });

    it('clamps out-of-range levels into [0,1]', () => {
        setVoiceLevels({ user: 5, agent: -3 });
        expect(readLevels()).toEqual({ user: 1, agent: 0 });
    });

    it('treats missing channels as silent', () => {
        setVoiceLevels({ user: 0.7 });
        expect(readLevels()).toEqual({ user: 0.7, agent: 0 });
    });

    it('scales bar heights by real loudness (louder → taller)', () => {
        setVoiceLevels({ agent: 0.2 });
        const quiet = Math.max(...readBars(7).agent);
        setVoiceLevels({ agent: 0.9 });
        const loud = Math.max(...readBars(7).agent);
        expect(loud).toBeGreaterThan(quiet);
    });

    it('a silent stream reads exactly flat (no idle CSS-style motion)', () => {
        setVoiceLevels({ user: 0, agent: 0.6 });
        const bars = readBars(7);
        expect(bars.user.every((v) => v === 0)).toBe(true);
        expect(Math.max(...bars.agent)).toBeGreaterThan(0);
    });

    it('uses a centre-weighted bell profile (middle bar >= edge bars)', () => {
        setVoiceLevels({ agent: 1 });
        const bars = readBars(7).agent;
        const mid = bars[3];
        expect(mid).toBeGreaterThanOrEqual(bars[0]);
        expect(mid).toBeGreaterThanOrEqual(bars[6]);
    });

    it('keeps every bar within [0,1] even at full level', () => {
        setVoiceLevels({ user: 1, agent: 1 });
        const bars = readBars(7);
        for (const v of [...bars.user, ...bars.agent]) {
            expect(v).toBeGreaterThanOrEqual(0);
            expect(v).toBeLessThanOrEqual(1);
        }
    });

    it('reset returns to flat + inactive', () => {
        setVoiceLevels({ user: 0.8, agent: 0.8 });
        resetVoiceLevels();
        expect(isVoiceLevelsActive()).toBe(false);
        expect(readLevels()).toEqual({ user: 0, agent: 0 });
    });
});
