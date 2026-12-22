import { storage } from '@/sync/storage';
import { VOICE_CONFIG, OPENAI_REALTIME_CONFIG } from './voiceConfig';
import { OPENAI_REALTIME_TOOLS, SILENT_TOOLS, dispatchRealtimeTool } from './openaiRealtimeTools';
import type { VoiceSessionConfig } from './types';

export function dbg(...args: unknown[]) {
    if (VOICE_CONFIG.ENABLE_DEBUG_LOGGING) {
        console.log('[OpenAIRealtime]', ...args);
    }
}

export type SendEvent = (payload: Record<string, unknown>) => boolean;

export function parseCallId(location: string | null | undefined, fallbackSeed: number): string {
    const id = (location || '').split('/').filter(Boolean).pop();
    return id || `rt_${fallbackSeed}`;
}

export function notifyConnected(): void {
    storage.getState().setRealtimeStatus('connected');
    storage.getState().setRealtimeMode('idle');
}

export function notifySessionClosed(): boolean {
    const prev = storage.getState().realtimeStatus;
    storage.getState().setRealtimeStatus('disconnected');
    storage.getState().setRealtimeMode('idle', true);
    storage.getState().clearRealtimeModeDebounce();
    const wasLive = prev === 'connected' || prev === 'connecting';
    if (wasLive) {
        storage.getState().incrementVoiceSessionGeneration();
    }
    return wasLive;
}

export class RealtimeProtocol {
    private config: VoiceSessionConfig | null = null;
    private agentAudioActive = false;
    private userSpeaking = false;
    private greeted = false;

    constructor(private readonly send: SendEvent) {}

    reset(config: VoiceSessionConfig): void {
        this.config = config;
        this.agentAudioActive = false;
        this.userSpeaking = false;
        this.greeted = false;
    }

    sendTextMessage(message: string): void {
        if (!this.send({
            type: 'conversation.item.create',
            item: {
                type: 'message',
                role: 'user',
                content: [{ type: 'input_text', text: message }],
            },
        })) return;
        this.send({ type: 'response.create' });
    }

    sendContextualUpdate(update: string): void {
        this.send({
            type: 'conversation.item.create',
            item: {
                type: 'message',
                role: 'user',
                content: [{
                    type: 'input_text',
                    text: `(background context — do not respond, just take note)\n${update}`,
                }],
            },
        });
    }

    sendSessionUpdate(): void {
        const cfg = this.config;
        this.send({
            type: 'session.update',
            session: {
                type: 'realtime',
                ...(cfg?.systemPrompt ? { instructions: cfg.systemPrompt } : {}),
                audio: {
                    input: {
                        turn_detection: OPENAI_REALTIME_CONFIG.TURN_DETECTION,
                        transcription: { model: OPENAI_REALTIME_CONFIG.TRANSCRIPTION_MODEL },
                    },
                    output: {
                        ...(cfg?.voice ? { voice: cfg.voice } : {}),
                        speed: OPENAI_REALTIME_CONFIG.SPEED,
                    },
                },
                tools: OPENAI_REALTIME_TOOLS,
                tool_choice: 'auto',
            },
        });
    }

    sendGreeting(): void {
        if (this.greeted) return;
        this.greeted = true;
        const firstMessage = this.config?.firstMessage;
        if (!firstMessage) return;
        this.send({
            type: 'response.create',
            response: { instructions: `Greet the user by saying exactly: "${firstMessage}"` },
        });
    }

    handleServerEvent(data: unknown): void {
        let ev: any;
        try {
            ev = JSON.parse(typeof data === 'string' ? data : String(data));
        } catch {
            return;
        }
        const kind: string = ev.type || '';

        switch (kind) {
            case 'session.created':
            case 'session.updated':
                dbg(kind);
                break;

            case 'output_audio_buffer.started':
                this.agentAudioActive = true;
                storage.getState().setRealtimeMode('agent-speaking');
                break;
            case 'output_audio_buffer.stopped':
            case 'output_audio_buffer.cleared':
                this.agentAudioActive = false;
                storage.getState().setRealtimeMode(this.userSpeaking ? 'user-speaking' : 'idle');
                break;

            case 'input_audio_buffer.speech_started':
                this.userSpeaking = true;
                if (this.agentAudioActive) {
                    this.send({ type: 'output_audio_buffer.clear' });
                } else {
                    storage.getState().setRealtimeMode('user-speaking', true);
                }
                break;
            case 'input_audio_buffer.speech_stopped':
                this.userSpeaking = false;
                if (!this.agentAudioActive) {
                    storage.getState().setRealtimeMode('idle');
                }
                break;

            case 'conversation.item.input_audio_transcription.completed':
                dbg('user said:', ev.transcript);
                break;
            case 'response.output_audio_transcript.done':
            case 'response.audio_transcript.done':
                dbg('agent said:', ev.transcript);
                break;

            case 'response.function_call_arguments.done':
                void this.runTool(ev);
                break;

            case 'error':
                console.warn('[OpenAIRealtime] server error:', JSON.stringify(ev).slice(0, 400));
                break;

            default:
                break;
        }
    }

    private async runTool(ev: any): Promise<void> {
        const name: string = ev.name || '';
        const callId: string = ev.call_id || '';
        let args: unknown = {};
        try {
            args = ev.arguments ? JSON.parse(ev.arguments) : {};
        } catch {
            args = {};
        }
        dbg('tool call', name, args);

        const output = await dispatchRealtimeTool(name, args);

        this.send({
            type: 'conversation.item.create',
            item: {
                type: 'function_call_output',
                call_id: callId,
                output: typeof output === 'string' ? output.slice(0, 6000) : JSON.stringify(output),
            },
        });

        if (!SILENT_TOOLS.has(name)) {
            this.send({ type: 'response.create' });
        }
    }
}
