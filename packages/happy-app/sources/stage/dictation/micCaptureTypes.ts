export interface MicCaptureHandlers {
    onPcm: (pcm: Int16Array) => void;
    onLevel: (level: number) => void;
}

export interface MicCapture {
    stop(): void;
}

export class MicCaptureError extends Error {
    readonly isMicCaptureError = true;
    constructor(readonly failure: 'permission' | 'no-device', message?: string) {
        super(message ?? failure);
        Object.setPrototypeOf(this, MicCaptureError.prototype);
    }
}
