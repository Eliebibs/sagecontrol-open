import React, { useEffect, useRef } from 'react';
import { RealtimeHttpError } from './realtimeFailure';
import {
    RTCPeerConnection,
    RTCSessionDescription,
    mediaDevices,
    type MediaStream,
} from '@livekit/react-native-webrtc';
import { AudioSession } from '@livekit/react-native';
import { registerVoiceSession } from './RealtimeSession';
import { storage } from '@/sync/storage';
import { OPENAI_REALTIME_CONFIG } from './voiceConfig';
import { setVoiceLevels, resetVoiceLevels } from './voiceAudioLevels';
import {
    RealtimeProtocol,
    dbg,
    parseCallId,
    notifyConnected,
    notifySessionClosed,
} from './openaiRealtimeProtocol';
import type { VoiceSession, VoiceSessionConfig } from './types';

const STATS_POLL_MS = 150;

class NativeOpenAIRealtimeVoiceSession implements VoiceSession {
    private pc: RTCPeerConnection | null = null;
    private dc: any = null;
    private micStream: MediaStream | null = null;
    private statsTimer: ReturnType<typeof setInterval> | null = null;
    private audioSessionStarted = false;

    private readonly protocol = new RealtimeProtocol((payload) => this.sendEvent(payload));

    async startSession(config: VoiceSessionConfig): Promise<string | null> {
        if (!config.clientSecret) {
            throw new Error('No OpenAI Realtime client secret provided');
        }
        this.protocol.reset(config);

        storage.getState().setRealtimeStatus('connecting');

        await this.startAudioSession();

        try {
            this.micStream = await mediaDevices.getUserMedia({ audio: true }) as MediaStream;
        } catch (error) {
            console.error('[OpenAIRealtime] mic capture failed:', error);
            await this.stopAudioSession();
            storage.getState().setRealtimeStatus('error');
            throw error;
        }

        const pc = new RTCPeerConnection({});
        this.pc = pc;

        // @ts-expect-error RN lib event typing is looser than the DOM lib.
        pc.addEventListener('track', (event: any) => {
            dbg('remote track', event?.track?.kind);
        });

        for (const track of this.micStream.getTracks()) {
            pc.addTrack(track, this.micStream);
        }

        // @ts-expect-error RN lib event typing is looser than the DOM lib.
        pc.addEventListener('connectionstatechange', () => {
            const state = pc.connectionState;
            dbg('connectionState', state);
            if (state === 'connected') {
                notifyConnected();
                this.startStatsPolling();
            } else if (state === 'failed' || state === 'disconnected' || state === 'closed') {
                this.handleClosed();
            }
        });

        const dc: any = pc.createDataChannel('oai-events');
        this.dc = dc;
        dc.addEventListener('open', () => {
            dbg('data channel open');
            this.protocol.sendSessionUpdate();
            this.protocol.sendGreeting();
        });
        dc.addEventListener('message', (event: any) => this.protocol.handleServerEvent(event?.data));
        dc.addEventListener('error', (event: any) => console.warn('[OpenAIRealtime] data channel error:', event));

        const offer = await pc.createOffer({});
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
            this.teardown();
            storage.getState().setRealtimeStatus('error');
            throw new RealtimeHttpError(sdpResponse.status, body);
        }

        const answerSdp = await sdpResponse.text();
        await pc.setRemoteDescription(new RTCSessionDescription({ type: 'answer', sdp: answerSdp }));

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

    private async startAudioSession(): Promise<void> {
        try {
            await AudioSession.configureAudio({ ios: { defaultOutput: 'speaker' } });
            await AudioSession.startAudioSession();
            await AudioSession.setAppleAudioConfiguration({
                audioCategory: 'playAndRecord',
                audioCategoryOptions: ['defaultToSpeaker', 'allowBluetooth', 'allowBluetoothA2DP', 'mixWithOthers'],
                audioMode: 'voiceChat',
            });
            this.audioSessionStarted = true;
        } catch (error) {
            console.warn('[OpenAIRealtime] audio session config failed:', error);
        }
    }

    private async stopAudioSession(): Promise<void> {
        if (!this.audioSessionStarted) return;
        this.audioSessionStarted = false;
        try {
            await AudioSession.stopAudioSession();
        } catch (error) {
            console.warn('[OpenAIRealtime] audio session stop failed:', error);
        }
    }

    private startStatsPolling(): void {
        if (this.statsTimer) return;
        this.statsTimer = setInterval(() => { void this.pollAudioLevels(); }, STATS_POLL_MS);
    }

    private async pollAudioLevels(): Promise<void> {
        const pc = this.pc;
        if (!pc) return;
        try {
            const report: any = await pc.getStats();
            let user = 0;
            let agent = 0;
            const consider = (stat: any) => {
                if (!stat || typeof stat.audioLevel !== 'number') return;
                const kind = stat.kind || stat.mediaType;
                if (kind && kind !== 'audio') return;
                if (stat.type === 'media-source' || stat.type === 'outbound-rtp') {
                    user = Math.max(user, stat.audioLevel);
                } else if (stat.type === 'inbound-rtp' || stat.type === 'remote-inbound-rtp') {
                    agent = Math.max(agent, stat.audioLevel);
                }
            };
            if (typeof report?.forEach === 'function') {
                report.forEach(consider);
            } else if (report) {
                for (const key of Object.keys(report)) consider(report[key]);
            }
            setVoiceLevels({ user, agent });
        } catch {
        }
    }

    private stopStatsPolling(): void {
        if (this.statsTimer) {
            clearInterval(this.statsTimer);
            this.statsTimer = null;
        }
        resetVoiceLevels();
    }

    private handleClosed(): void {
        this.teardown();
        notifySessionClosed();
    }

    private teardown(): void {
        this.stopStatsPolling();
        try { this.dc?.close?.(); } catch {  }
        try { this.pc?.close?.(); } catch {  }
        if (this.micStream) {
            for (const track of this.micStream.getTracks()) {
                try { track.stop(); } catch {  }
            }
        }
        void this.stopAudioSession();
        this.dc = null;
        this.pc = null;
        this.micStream = null;
    }
}

export const RealtimeVoiceSession: React.FC = () => {
    const hasRegistered = useRef(false);

    useEffect(() => {
        if (!hasRegistered.current) {
            try {
                dbg('registering native OpenAI Realtime voice session');
                registerVoiceSession(new NativeOpenAIRealtimeVoiceSession());
                hasRegistered.current = true;
            } catch (error) {
                console.error('[OpenAIRealtime] failed to register native voice session:', error);
            }
        }
    }, []);

    return null;
};
