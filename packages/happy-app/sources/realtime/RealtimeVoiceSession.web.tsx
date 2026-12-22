import React, { useEffect, useRef } from 'react';
import { RealtimeHttpError } from './realtimeFailure';
import { registerVoiceSession } from './RealtimeSession';
import { storage } from '@/sync/storage';
import { OPENAI_REALTIME_CONFIG } from './voiceConfig';
import { attachMicStream, attachAgentStream, teardownVoiceTap } from './voiceAudioTap';
import {
    RealtimeProtocol,
    dbg,
    parseCallId,
    notifyConnected,
    notifySessionClosed,
} from './openaiRealtimeProtocol';
import type { VoiceSession, VoiceSessionConfig } from './types';

class OpenAIRealtimeVoiceSession implements VoiceSession {
    private pc: RTCPeerConnection | null = null;
    private dc: RTCDataChannel | null = null;
    private audioEl: HTMLAudioElement | null = null;
    private micStream: MediaStream | null = null;

    private readonly protocol = new RealtimeProtocol((payload) => this.sendEvent(payload));

    async startSession(config: VoiceSessionConfig): Promise<string | null> {
        if (!config.clientSecret) {
            throw new Error('No OpenAI Realtime client secret provided');
        }
        this.protocol.reset(config);

        storage.getState().setRealtimeStatus('connecting');

        try {
            this.micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (error) {
            console.error('[OpenAIRealtime] mic permission failed:', error);
            storage.getState().setRealtimeStatus('error');
            throw error;
        }

        attachMicStream(this.micStream);

        const pc = new RTCPeerConnection();
        this.pc = pc;

        this.audioEl = new Audio();
        this.audioEl.autoplay = true;
        pc.ontrack = (event) => {
            dbg('remote track', event.track.kind);
            const remoteStream = event.streams[0];
            if (this.audioEl) {
                this.audioEl.srcObject = remoteStream;
            }
            if (remoteStream) {
                attachAgentStream(remoteStream);
            }
        };

        for (const track of this.micStream.getTracks()) {
            pc.addTrack(track, this.micStream);
        }

        pc.onconnectionstatechange = () => {
            const state = pc.connectionState;
            dbg('connectionState', state);
            if (state === 'connected') {
                notifyConnected();
            } else if (state === 'failed' || state === 'disconnected' || state === 'closed') {
                this.handleClosed();
            }
        };

        const dc = pc.createDataChannel('oai-events');
        this.dc = dc;
        dc.onopen = () => {
            dbg('data channel open');
            this.protocol.sendSessionUpdate();
            this.protocol.sendGreeting();
        };
        dc.onmessage = (event) => this.protocol.handleServerEvent(event.data);
        dc.onerror = (event) => console.warn('[OpenAIRealtime] data channel error:', event);

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);

        const sdpResponse = await fetch(OPENAI_REALTIME_CONFIG.CALLS_URL, {
            method: 'POST',
            body: offer.sdp,
            headers: {
                Authorization: `Bearer ${config.clientSecret}`,
                'Content-Type': 'application/sdp',
            },
        });

        if (!sdpResponse.ok) {
            const body = await sdpResponse.text().catch(() => '');
            console.error('[OpenAIRealtime] SDP exchange failed:', sdpResponse.status, body.slice(0, 300));
            storage.getState().setRealtimeStatus('error');
            throw new RealtimeHttpError(sdpResponse.status, body);
        }

        const answerSdp = await sdpResponse.text();
        await pc.setRemoteDescription({ type: 'answer', sdp: answerSdp });

        const callId = parseCallId(sdpResponse.headers.get('Location'), Date.now());
        dbg('SDP answer applied, callId', callId);
        return callId;
    }

    async endSession(): Promise<void> {
        this.teardown();
        storage.getState().setRealtimeStatus('disconnected');
    }

    sendTextMessage(message: string): void {
        this.protocol.sendTextMessage(message);
    }

    sendContextualUpdate(update: string): void {
        this.protocol.sendContextualUpdate(update);
    }

    private sendEvent(payload: Record<string, unknown>): boolean {
        if (!this.dc || this.dc.readyState !== 'open') {
            dbg('drop event, channel not open:', payload.type);
            return false;
        }
        this.dc.send(JSON.stringify(payload));
        return true;
    }

    private handleClosed(): void {
        this.teardown();
        notifySessionClosed();
    }

    private teardown(): void {
        teardownVoiceTap();
        try { this.dc?.close(); } catch {  }
        try { this.pc?.close(); } catch {  }
        if (this.micStream) {
            for (const track of this.micStream.getTracks()) {
                try { track.stop(); } catch {  }
            }
        }
        if (this.audioEl) {
            try { this.audioEl.srcObject = null; } catch {  }
        }
        this.dc = null;
        this.pc = null;
        this.micStream = null;
        this.audioEl = null;
    }
}

export const RealtimeVoiceSession: React.FC = () => {
    const hasRegistered = useRef(false);

    useEffect(() => {
        if (!hasRegistered.current) {
            try {
                dbg('registering OpenAI Realtime voice session');
                registerVoiceSession(new OpenAIRealtimeVoiceSession());
                hasRegistered.current = true;
            } catch (error) {
                console.error('[OpenAIRealtime] failed to register voice session:', error);
            }
        }
    }, []);

    return null;
};
