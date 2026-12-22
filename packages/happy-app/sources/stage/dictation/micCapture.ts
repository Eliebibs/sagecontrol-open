import { AudioManager, AudioRecorder } from 'react-native-audio-api';

import { Downsampler, blockLevel } from './pcm';
import type { MicCapture, MicCaptureHandlers } from './micCaptureTypes';
import { MicCaptureError } from './micCaptureTypes';

const REQUEST_RATE = 16_000;

export async function startMicCapture(handlers: MicCaptureHandlers): Promise<MicCapture> {
    try {
        AudioManager.setAudioSessionOptions({ iosCategory: 'playAndRecord', iosMode: 'default', iosOptions: ['defaultToSpeaker', 'allowBluetooth'] });
        await AudioManager.setAudioSessionActivity(true);
        const recorder = new AudioRecorder({ sampleRate: REQUEST_RATE, bufferLengthInSamples: 1600 });
        let down: Downsampler | null = null;
        let open = true;
        recorder.onAudioReady((ev) => {
            if (!open) return;
            const block = ev.buffer.getChannelData(0);
            down ??= new Downsampler(ev.buffer.sampleRate || REQUEST_RATE);
            handlers.onLevel(blockLevel(block));
            const pcm = down.push(block);
            if (pcm.length) handlers.onPcm(pcm);
        });
        recorder.start();
        return {
            stop() {
                if (!open) return;
                open = false;
                try { recorder.stop(); } catch {  }
                void AudioManager.setAudioSessionActivity(false);
            },
        };
    } catch (e) {
        throw new MicCaptureError('permission', e instanceof Error ? e.message : String(e));
    }
}
