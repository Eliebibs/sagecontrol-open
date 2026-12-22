import type { OpenAIFailureCause } from './realtimeFailure';

export type RealtimeCallStage = 'audio-session' | 'mic' | 'offer' | 'sdp-http' | 'sdp-apply';

export class RealtimeCallError extends Error {
    readonly isRealtimeCallError = true;
    openaiCause?: OpenAIFailureCause | null;
    constructor(readonly stage: RealtimeCallStage, message: string, readonly cause_?: unknown, openaiCause?: OpenAIFailureCause | null) {
        super(message);
        Object.setPrototypeOf(this, RealtimeCallError.prototype);
        this.openaiCause = openaiCause ?? null;
    }
}

export interface RealtimeCallOptions {
    clientSecret: string;
    onChannelOpen: () => void;
    onMessage: (data: unknown) => void;
    onConnected?: () => void;
    onLevel?: (level: number) => void;
    onClosed: () => void;
}

export interface RealtimeCall {
    callId: string;
    send(payload: Record<string, unknown>): boolean;
    isOpen(): boolean;
    close(): void;
}

export function describeError(e: unknown): string {
    if (e instanceof Error) return e.message || e.name;
    if (e && typeof e === 'object' && typeof (e as { message?: unknown }).message === 'string') return (e as { message: string }).message;
    return String(e);
}
