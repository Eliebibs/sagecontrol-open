import { RTCPeerConnection, RTCSessionDescription, mediaDevices, type MediaStream } from '@livekit/react-native-webrtc';
import { AudioSession } from '@livekit/react-native';

import { OPENAI_REALTIME_CONFIG } from './voiceConfig';
import { classifyOpenAIHttpFailure } from './realtimeFailure';
import { parseCallId } from './openaiRealtimeProtocol';
import { RealtimeCallError, describeError, type RealtimeCall, type RealtimeCallOptions } from './realtimeCallTypes';

export * from './realtimeCallTypes';

const LEVEL_POLL_MS = 66;

export async function openRealtimeCall(opts: RealtimeCallOptions): Promise<RealtimeCall> {
    let audioSessionStarted = false;
    try {
        await AudioSession.configureAudio({ ios: { defaultOutput: 'speaker' } });
        await AudioSession.startAudioSession();
        await AudioSession.setAppleAudioConfiguration({
            audioCategory: 'playAndRecord',
            audioCategoryOptions: ['defaultToSpeaker', 'allowBluetooth', 'allowBluetoothA2DP', 'mixWithOthers'],
            audioMode: 'voiceChat',
        });
        audioSessionStarted = true;
    } catch (error) {
        console.warn('[RealtimeCall] audio session config failed:', error);
    }
    const stopAudio = () => {
        if (!audioSessionStarted) return;
        audioSessionStarted = false;
        void AudioSession.stopAudioSession().catch(() => {});
    };

    let stream: MediaStream;
    try {
        stream = await mediaDevices.getUserMedia({ audio: true }) as MediaStream;
    } catch (e) {
        stopAudio();
        throw new RealtimeCallError('mic', describeError(e), e);
    }

    const pc = new RTCPeerConnection({});
    let dc: any = null;
    let closing = false;

    let levelTimer: ReturnType<typeof setInterval> | null = null;
    const close = () => {
        closing = true;
        if (levelTimer) { clearInterval(levelTimer); levelTimer = null; }
        try { dc?.close?.(); } catch {  }
        try { pc.close(); } catch {  }
        for (const track of stream.getTracks()) { try { track.stop(); } catch {  } }
        stopAudio();
    };

    let stage: 'offer' | 'sdp-http' | 'sdp-apply' = 'offer';
    try {
        for (const track of stream.getTracks()) pc.addTrack(track, stream);

        // @ts-expect-error RN lib event typing is looser than the DOM lib.
        pc.addEventListener('connectionstatechange', () => {
            if (closing) return;
            const state = pc.connectionState;
            if (state === 'connected') {
                opts.onConnected?.();
            } else if (state === 'failed' || state === 'disconnected' || state === 'closed') {
                close();
                opts.onClosed();
            }
        });

        dc = pc.createDataChannel('oai-events');
        dc.addEventListener('open', () => opts.onChannelOpen());
        dc.addEventListener('message', (event: any) => opts.onMessage(event?.data));
        dc.addEventListener('error', (event: any) => console.warn('[RealtimeCall] data channel error:', event));

        if (opts.onLevel) {
            levelTimer = setInterval(async () => {
                try {
                    const report: any = await pc.getStats();
                    let level = 0;
                    report.forEach((stat: any) => {
                        if (typeof stat?.audioLevel !== 'number') return;
                        if (stat.kind && stat.kind !== 'audio') return;
                        if (stat.type === 'media-source' || stat.type === 'outbound-rtp') level = Math.max(level, stat.audioLevel);
                    });
                    if (!closing) opts.onLevel?.(level);
                } catch {  }
            }, LEVEL_POLL_MS);
        }

        const offer = await pc.createOffer({});
        await pc.setLocalDescription(offer);

        stage = 'sdp-http';
        const res = await fetch(OPENAI_REALTIME_CONFIG.CALLS_URL, {
            method: 'POST',
            body: offer.sdp,
            headers: { Authorization: `Bearer ${opts.clientSecret}`, 'Content-Type': 'application/sdp' },
        });
        if (!res.ok) {
            const body = await res.text().catch(() => '');
            console.error('[RealtimeCall] SDP exchange failed:', res.status, body.slice(0, 300));
            throw new RealtimeCallError('sdp-http', `SDP ${res.status}`, undefined, classifyOpenAIHttpFailure(res.status, body));
        }
        stage = 'sdp-apply';
        await pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: await res.text() }));

        return {
            callId: parseCallId(res.headers.get('Location'), Date.now()),
            send(payload) {
                if (!dc || dc.readyState !== 'open') return false;
                dc.send(JSON.stringify(payload));
                return true;
            },
            isOpen: () => !!dc && dc.readyState === 'open',
            close,
        };
    } catch (e) {
        close();
        throw e instanceof RealtimeCallError ? e : new RealtimeCallError(stage, describeError(e), e);
    }
}
