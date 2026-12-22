import { barsFromFrequencyData, rmsLevel } from './voiceVisualState';

type Channel = 'user' | 'agent';

interface Tap {
    source: MediaStreamAudioSourceNode;
    analyser: AnalyserNode;
    timeBuf: Uint8Array<ArrayBuffer>;
    freqBuf: Uint8Array<ArrayBuffer>;
}

const FFT_SIZE = 256;

let audioContext: AudioContext | null = null;
const taps: Partial<Record<Channel, Tap>> = {};

function hasWebAudio(): boolean {
    return typeof window !== 'undefined' &&
        (typeof window.AudioContext !== 'undefined' ||
            typeof (window as any).webkitAudioContext !== 'undefined');
}

function getContext(): AudioContext | null {
    if (!hasWebAudio()) return null;
    if (!audioContext || audioContext.state === 'closed') {
        const Ctor = window.AudioContext || (window as any).webkitAudioContext;
        audioContext = new Ctor();
    }
    if (audioContext.state === 'suspended') {
        void audioContext.resume().catch(() => {  });
    }
    return audioContext;
}

function attach(channel: Channel, stream: MediaStream): void {
    if (!stream || stream.getAudioTracks().length === 0) return;
    const ctx = getContext();
    if (!ctx) return;

    detachChannel(channel);
    try {
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = FFT_SIZE;
        analyser.smoothingTimeConstant = 0.6;
        source.connect(analyser);
        taps[channel] = {
            source,
            analyser,
            timeBuf: new Uint8Array(new ArrayBuffer(analyser.fftSize)),
            freqBuf: new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount)),
        };
    } catch (err) {
        console.warn('[voiceAudioTap] failed to attach', channel, err);
    }
}

export function attachMicStream(stream: MediaStream): void {
    attach('user', stream);
}

export function attachAgentStream(stream: MediaStream): void {
    attach('agent', stream);
}

function detachChannel(channel: Channel): void {
    const tap = taps[channel];
    if (!tap) return;
    try { tap.source.disconnect(); } catch {  }
    try { tap.analyser.disconnect(); } catch {  }
    delete taps[channel];
}

export function readLevels(): { user: number; agent: number } {
    const out = { user: 0, agent: 0 };
    for (const channel of ['user', 'agent'] as Channel[]) {
        const tap = taps[channel];
        if (!tap) continue;
        tap.analyser.getByteTimeDomainData(tap.timeBuf);
        out[channel] = rmsLevel(tap.timeBuf);
    }
    return out;
}

export function readBars(bandCount: number): { user: number[]; agent: number[] } {
    const out = { user: new Array(bandCount).fill(0), agent: new Array(bandCount).fill(0) };
    for (const channel of ['user', 'agent'] as Channel[]) {
        const tap = taps[channel];
        if (!tap) continue;
        tap.analyser.getByteFrequencyData(tap.freqBuf);
        out[channel] = barsFromFrequencyData(tap.freqBuf, bandCount);
    }
    return out;
}

export function isVoiceTapActive(): boolean {
    return Boolean(taps.user || taps.agent);
}

export function teardownVoiceTap(): void {
    detachChannel('user');
    detachChannel('agent');
    if (audioContext && audioContext.state !== 'closed') {
        void audioContext.close().catch(() => {  });
    }
    audioContext = null;
}
