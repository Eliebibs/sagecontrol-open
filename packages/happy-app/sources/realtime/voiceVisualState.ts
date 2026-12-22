export type RealtimeStatus = 'disconnected' | 'connecting' | 'connected' | 'error';
export type RealtimeMode = 'idle' | 'agent-speaking' | 'user-speaking';
export type VoiceSpeaker = 'user' | 'agent' | null;

export interface VoiceVisual {
    isLive: boolean;
    isConnecting: boolean;
    isConnected: boolean;
    isError: boolean;
    pulseActive: boolean;
    activeSpeaker: VoiceSpeaker;
}

export function deriveVoiceVisual(status: RealtimeStatus, mode: RealtimeMode): VoiceVisual {
    const isConnecting = status === 'connecting';
    const isConnected = status === 'connected';
    const isError = status === 'error';
    const isLive = status !== 'disconnected';

    let activeSpeaker: VoiceSpeaker = null;
    if (isConnected) {
        if (mode === 'agent-speaking') activeSpeaker = 'agent';
        else if (mode === 'user-speaking') activeSpeaker = 'user';
    }

    const pulseActive = isConnecting || isConnected;

    return { isLive, isConnecting, isConnected, isError, pulseActive, activeSpeaker };
}

export function clamp01(v: number): number {
    if (Number.isNaN(v)) return 0;
    if (v < 0) return 0;
    if (v > 1) return 1;
    return v;
}

export function rmsLevel(timeData: ArrayLike<number>): number {
    const n = timeData.length;
    if (n === 0) return 0;
    let sumSq = 0;
    for (let i = 0; i < n; i++) {
        const centered = (timeData[i] - 128) / 128;
        sumSq += centered * centered;
    }
    return clamp01(Math.sqrt(sumSq / n));
}

export function barsFromFrequencyData(freqData: ArrayLike<number>, bandCount: number): number[] {
    const bars: number[] = new Array(Math.max(0, bandCount)).fill(0);
    const n = freqData.length;
    if (n === 0 || bandCount <= 0) return bars;

    const usable = Math.max(1, Math.floor(n * 0.7));
    const perBand = Math.max(1, Math.floor(usable / bandCount));

    for (let b = 0; b < bandCount; b++) {
        const start = b * perBand;
        const end = Math.min(usable, start + perBand);
        let sum = 0;
        let count = 0;
        for (let i = start; i < end; i++) {
            sum += freqData[i];
            count++;
        }
        const avg = count > 0 ? sum / count : 0;
        bars[b] = clamp01(avg / 255);
    }
    return bars;
}

export function smooth(prev: number, next: number, attack = 0.6, release = 0.15): number {
    const coeff = next > prev ? attack : release;
    return prev + (next - prev) * coeff;
}
