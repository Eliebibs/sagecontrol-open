import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createFramePainter } from './framePainter';

const realWorker = globalThis.Worker;
const realURL = globalThis.URL.createObjectURL;

class FakeWorker {
    static last: FakeWorker | null = null;
    messages: { msg: unknown; transfer?: Transferable[] }[] = [];
    terminated = false;
    onmessage: ((e: MessageEvent) => void) | null = null;
    onerror: (() => void) | null = null;
    constructor() { FakeWorker.last = this; }
    postMessage(msg: unknown, transfer?: Transferable[]) { this.messages.push({ msg, transfer }); }
    terminate() { this.terminated = true; }
}

beforeEach(() => {
    (globalThis as Record<string, unknown>).Worker = FakeWorker as unknown as typeof Worker;
    (globalThis as Record<string, unknown>).createImageBitmap = (() => Promise.resolve({})) as unknown as typeof createImageBitmap;
    globalThis.URL.createObjectURL = vi.fn(() => 'blob:fake') as unknown as typeof URL.createObjectURL;
    globalThis.URL.revokeObjectURL = vi.fn() as unknown as typeof URL.revokeObjectURL;
    FakeWorker.last = null;
});
afterEach(() => {
    (globalThis as Record<string, unknown>).Worker = realWorker;

    globalThis.URL.createObjectURL = realURL;
});

describe('createFramePainter', () => {
    it('requests the retained frame on asynchronous worker failure even for a static page', () => {
        const recover = vi.fn();
        const painter = createFramePainter(vi.fn(), vi.fn(), recover)!;
        painter.paint(new ArrayBuffer(8), { width: 390, height: 600 });
        FakeWorker.last!.onerror!();
        expect(recover).toHaveBeenCalledOnce();
        expect(FakeWorker.last!.terminated).toBe(true);
        painter.dispose();
        FakeWorker.last!.onerror!();
        expect(recover).toHaveBeenCalledOnce();
    });

    it('decodes off the main thread when the engine supports it', () => {
        const painter = createFramePainter(() => { });
        expect(painter).not.toBeNull();
        expect(painter!.offThread).toBe(true);
    });

    it('TRANSFERS each frame rather than copying it', () => {
        const painter = createFramePainter(() => { })!;
        const buf = new ArrayBuffer(1024);
        painter.paint(buf);
        const frame = FakeWorker.last!.messages.at(-1)!;
        expect((frame.msg as { type: string }).type).toBe('frame');
        expect(frame.transfer).toEqual([buf]);
    });

    it('hands decoded bitmaps back to the caller', () => {
        const seen: ImageBitmap[] = [];
        createFramePainter((b) => seen.push(b));
        const bitmap = { width: 1308, height: 1890 } as unknown as ImageBitmap;
        FakeWorker.last!.onmessage!({ data: { type: 'bitmap', bitmap } } as MessageEvent);
        expect(seen).toEqual([bitmap]);
    });

    it('releases the worker and the blob url on dispose', () => {
        const painter = createFramePainter(() => { })!;
        painter.dispose();
        expect(FakeWorker.last!.terminated).toBe(true);
        expect(globalThis.URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake');
    });

    it('returns null (caller decodes inline) when the engine has no Worker', () => {
        delete (globalThis as Record<string, unknown>).Worker;
        expect(createFramePainter(() => { })).toBeNull();
    });

    it('falls back after worker decode failure, keeping page size attached to its pixels', () => {
        const fallback = vi.fn();
        const painter = createFramePainter(vi.fn(), fallback)!;
        const first = new ArrayBuffer(8);
        const size = { width: 390, height: 600 };
        FakeWorker.last!.onmessage!({ data: { type: 'fallback', buf: first, size } } as MessageEvent);
        expect(fallback).toHaveBeenCalledWith(first, size);
        const next = new ArrayBuffer(8);
        painter.paint(next, size);
        expect(fallback).toHaveBeenLastCalledWith(next, size);
        expect(FakeWorker.last!.terminated).toBe(true);
    });
});
