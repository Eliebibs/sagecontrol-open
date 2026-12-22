export const TARGET_RATE = 16_000;

export class Downsampler {
    private acc = 0;
    private count = 0;
    private pos = 0;
    private readonly ratio: number;

    constructor(inputRate: number) {
        this.ratio = inputRate / TARGET_RATE;
    }

    push(input: Float32Array): Int16Array {
        const out: number[] = [];
        for (let i = 0; i < input.length; i++) {
            this.acc += input[i]!;
            this.count++;
            this.pos += 1;
            if (this.pos >= this.ratio) {
                this.pos -= this.ratio;
                const v = Math.max(-1, Math.min(1, this.acc / this.count));
                out.push(v < 0 ? Math.round(v * 0x8000) : Math.round(v * 0x7fff));
                this.acc = 0;
                this.count = 0;
            }
        }
        return Int16Array.from(out);
    }
}

export function blockLevel(input: Float32Array): number {
    if (input.length === 0) return 0;
    let sum = 0;
    for (let i = 0; i < input.length; i++) sum += input[i]! * input[i]!;
    return Math.min(1, Math.sqrt(sum / input.length) * 4);
}

export function concatPcm(parts: readonly Int16Array[]): Int16Array {
    let n = 0;
    for (const p of parts) n += p.length;
    const out = new Int16Array(n);
    let o = 0;
    for (const p of parts) { out.set(p, o); o += p.length; }
    return out;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function pcmToBase64(pcm: Int16Array): string {
    const bytes = new Uint8Array(pcm.length * 2);
    for (let i = 0; i < pcm.length; i++) {
        const v = pcm[i]!;
        bytes[2 * i] = v & 0xff;
        bytes[2 * i + 1] = (v >> 8) & 0xff;
    }
    let out = '';
    for (let i = 0; i < bytes.length; i += 3) {
        const b0 = bytes[i]!, b1 = bytes[i + 1], b2 = bytes[i + 2];
        out += B64[b0 >> 2]! + B64[((b0 & 3) << 4) | ((b1 ?? 0) >> 4)]!;
        out += b1 === undefined ? '=' : B64[((b1 & 15) << 2) | ((b2 ?? 0) >> 6)]!;
        out += b2 === undefined ? '=' : B64[b2 & 63]!;
    }
    return out;
}
