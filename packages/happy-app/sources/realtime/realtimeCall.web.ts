import { OPENAI_REALTIME_CONFIG } from './voiceConfig';
import { classifyOpenAIHttpFailure } from './realtimeFailure';
import { rmsLevel } from './voiceVisualState';
import { parseCallId } from './openaiRealtimeProtocol';
import { RealtimeCallError, describeError, type RealtimeCall, type RealtimeCallOptions } from './realtimeCallTypes';

export * from './realtimeCallTypes';

export async function openRealtimeCall(opts: RealtimeCallOptions): Promise<RealtimeCall> {
    let stream: MediaStream;
    try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
        throw new RealtimeCallError('mic', (e as { name?: string })?.name ?? describeError(e), e);
    }

    const pc = new RTCPeerConnection();
    let dc: RTCDataChannel | null = null;
    let closing = false;

    let levelTimer: ReturnType<typeof setInterval> | null = null;
    let levelCtx: AudioContext | null = null;
    const close = () => {
        closing = true;
        if (levelTimer) { clearInterval(levelTimer); levelTimer = null; }
        if (levelCtx) { void levelCtx.close().catch(() => {}); levelCtx = null; }
        try { dc?.close(); } catch {  }
        try { pc.close(); } catch {  }
        for (const track of stream.getTracks()) { try { track.stop(); } catch {  } }
    };

    let stage: 'offer' | 'sdp-http' | 'sdp-apply' = 'offer';
    try {
        for (const track of stream.getTracks()) pc.addTrack(track, stream);
        pc.onconnectionstatechange = () => {
            if (closing) return;
            const state = pc.connectionState;
            if (state === 'connected') {
                opts.onConnected?.();
            } else if (state === 'failed' || state === 'disconnected' || state === 'closed') {
                close();
                opts.onClosed();
            }
        };
        dc = pc.createDataChannel('oai-events');
        dc.onopen = () => opts.onChannelOpen();
        dc.onmessage = (m) => opts.onMessage(m.data);

        if (opts.onLevel) {
            try {
                const Ctor = window.AudioContext || (window as any).webkitAudioContext;
                const ctx: AudioContext = new Ctor();
                levelCtx = ctx;
                const analyser = ctx.createAnalyser();
                analyser.fftSize = 256;
                ctx.createMediaStreamSource(stream).connect(analyser);
                const buf = new Uint8Array(new ArrayBuffer(analyser.fftSize));
                void ctx.resume().catch(() => {});
                levelTimer = setInterval(() => {
                    analyser.getByteTimeDomainData(buf);
                    opts.onLevel?.(rmsLevel(buf));
                }, 66);
            } catch (err) {
                console.warn('[RealtimeCall] level tap failed:', err);
            }
        }

        const offer = await pc.createOffer();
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
        await pc.setRemoteDescription({ type: 'answer', sdp: await res.text() });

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
