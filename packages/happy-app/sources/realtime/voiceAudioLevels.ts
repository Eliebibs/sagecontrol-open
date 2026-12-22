import { clamp01 } from './voiceVisualState';

type Channel = 'user' | 'agent';

let levels: Record<Channel, number> = { user: 0, agent: 0 };
let active = false;

export function setVoiceLevels(next: { user?: number; agent?: number }): void {
    levels = {
        user: clamp01(next.user ?? 0),
        agent: clamp01(next.agent ?? 0),
    };
    active = true;
}

export function resetVoiceLevels(): void {
    levels = { user: 0, agent: 0 };
    active = false;
}

export function isVoiceLevelsActive(): boolean {
    return active;
}

export function readLevels(): { user: number; agent: number } {
    return { user: levels.user, agent: levels.agent };
}

const profileCache = new Map<number, number[]>();
function bandProfile(bandCount: number): number[] {
    if (bandCount <= 0) return [];
    const cached = profileCache.get(bandCount);
    if (cached) return cached;
    const profile: number[] = new Array(bandCount);
    const mid = (bandCount - 1) / 2;
    const spread = Math.max(1, bandCount / 2);
    for (let i = 0; i < bandCount; i++) {
        const d = (i - mid) / spread;
        profile[i] = 0.55 + 0.45 * Math.exp(-(d * d) * 1.6);
    }
    profileCache.set(bandCount, profile);
    return profile;
}

export function readBars(bandCount: number): { user: number[]; agent: number[] } {
    const profile = bandProfile(bandCount);
    const build = (level: number) => profile.map((w) => clamp01(level * w));
    return { user: build(levels.user), agent: build(levels.agent) };
}
