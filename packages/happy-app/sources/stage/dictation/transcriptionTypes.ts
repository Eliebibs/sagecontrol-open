export type TranscriptionFailure = 'permission' | 'no-device' | 'offline' | 'unavailable' | 'network';

export class TranscriptionError extends Error {
    readonly isTranscriptionError = true;
    constructor(readonly failure: TranscriptionFailure, message?: string) {
        super(message ?? failure);
        Object.setPrototypeOf(this, TranscriptionError.prototype);
    }
}

export interface TranscriptionHandlers {
    onText: (text: string, final: boolean) => void;
    onFailed: (failure: TranscriptionFailure, detail: string) => void;
    onLevel?: (level: number) => void;
}

export interface TranscriptionSession {
    stop(opts?: { flush?: boolean }): Promise<void>;
}

export function describeStartFailure(e: unknown): { failure: TranscriptionFailure; detail: string } {
    const tagged = e as { isTranscriptionError?: boolean; failure?: TranscriptionFailure; message?: string } | null;
    if (tagged?.isTranscriptionError && tagged.failure) return { failure: tagged.failure, detail: tagged.message ?? tagged.failure };
    const mic = e as { isMicCaptureError?: boolean; failure?: TranscriptionFailure; message?: string } | null;
    if (mic?.isMicCaptureError && mic.failure) return { failure: mic.failure, detail: mic.message ?? mic.failure };
    const message = e instanceof Error ? e.message : String((e as { message?: unknown })?.message ?? e);
    return { failure: 'network', detail: message };
}

export function failureLine(label: string, detail: string): string {
    const d = detail.replace(/\s+/g, ' ').trim();
    if (!d) return label;
    return `${label}: ${d.length > 80 ? `${d.slice(0, 79)}…` : d}`;
}
