import { Downsampler, blockLevel } from './pcm';
import type { MicCapture, MicCaptureHandlers } from './micCaptureTypes';
import { MicCaptureError } from './micCaptureTypes';

export async function startMicCapture(handlers: MicCaptureHandlers): Promise<MicCapture> {
    let stream: MediaStream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
    } catch (e) {
        const name = (e as { name?: string })?.name ?? '';
        throw new MicCaptureError(/NotFound|DevicesNotFound|Overconstrained/i.test(name) ? 'no-device' : 'permission', name || String(e));
    }
    const Ctor: typeof AudioContext = window.AudioContext || (window as any).webkitAudioContext;
    const ctx = new Ctor();
    if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
    const source = ctx.createMediaStreamSource(stream);
    const proc = ctx.createScriptProcessor(4096, 1, 1);
    const down = new Downsampler(ctx.sampleRate);
    const mute = ctx.createGain();
    mute.gain.value = 0;
    let open = true;
    proc.onaudioprocess = (ev) => {
        if (!open) return;
        const block = ev.inputBuffer.getChannelData(0);
        handlers.onLevel(blockLevel(block));
        const pcm = down.push(block);
        if (pcm.length) handlers.onPcm(pcm);
    };
    source.connect(proc);
    proc.connect(mute);
    mute.connect(ctx.destination);
    return {
        stop() {
            if (!open) return;
            open = false;
            try { proc.disconnect(); source.disconnect(); mute.disconnect(); } catch {  }
            for (const t of stream.getTracks()) { try { t.stop(); } catch {  } }
            void ctx.close().catch(() => {});
        },
    };
}
