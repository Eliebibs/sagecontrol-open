import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BrowserService, type ScreencastFrame } from './service';
import { jpegSize } from './frame-size';
import { SETTLED_FRAME_DELAY_MS, SettledFrameCapture } from './settled-frame';

const live = Buffer.from('live');
const sharp = Buffer.from('sharp');
const changed = Buffer.from('changed');

describe('settled frame sequencing', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    function setup(capture = vi.fn(async () => sharp)) {
        const deliver = vi.fn();
        const current = vi.fn(() => true);
        return { capture, deliver, current, frames: new SettledFrameCapture({ capture, deliver, current }) };
    }

    it('keeps live frames immediate and sharpens once after motion stops', async () => {
        const { frames, capture, deliver } = setup();
        frames.stream(live);
        expect(deliver).toHaveBeenCalledExactlyOnceWith(live);
        await vi.advanceTimersByTimeAsync(SETTLED_FRAME_DELAY_MS - 1);
        frames.stream(changed);
        await vi.advanceTimersByTimeAsync(SETTLED_FRAME_DELAY_MS - 1);
        expect(capture).not.toHaveBeenCalled();
        await vi.advanceTimersByTimeAsync(1);
        expect(deliver.mock.calls.map(([data]) => data)).toEqual([live, changed, sharp]);
        expect(capture).toHaveBeenCalledTimes(1);
    });

    it('ignores screenshot-triggered duplicates without downgrade or capture loops', async () => {
        const { frames, capture, deliver } = setup();
        frames.stream(live);
        await vi.advanceTimersByTimeAsync(SETTLED_FRAME_DELAY_MS);
        for (let count = 0; count < 5; count++) {
            frames.stream(Buffer.from(live));
            await vi.advanceTimersByTimeAsync(SETTLED_FRAME_DELAY_MS);
        }
        expect(capture).toHaveBeenCalledTimes(1);
        expect(deliver.mock.calls.map(([data]) => data)).toEqual([live, sharp]);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('drops a stale capture and waits for the changed frame, never capturing concurrently', async () => {
        let finish: (data: Buffer) => void = () => {};
        const capture = vi.fn(() => new Promise<Buffer>((resolve) => { finish = resolve; }));
        const { frames, deliver } = setup(capture);
        frames.stream(live);
        await vi.advanceTimersByTimeAsync(SETTLED_FRAME_DELAY_MS);
        frames.stream(changed);
        await vi.advanceTimersByTimeAsync(SETTLED_FRAME_DELAY_MS * 2);
        expect(capture).toHaveBeenCalledTimes(1);
        finish(sharp);
        await vi.advanceTimersByTimeAsync(1);
        expect(capture).toHaveBeenCalledTimes(2);
        expect(deliver.mock.calls.map(([data]) => data)).toEqual([live, changed]);
        finish(sharp);
        await vi.advanceTimersByTimeAsync(0);
        expect(deliver).toHaveBeenLastCalledWith(sharp);
        frames.dispose();
    });

    it.each(['dispose', 'ownership'] as const)('rejects pending capture after %s changes', async (reason) => {
        let finish: (data: Buffer) => void = () => {};
        const capture = vi.fn(() => new Promise<Buffer>((resolve) => { finish = resolve; }));
        const { frames, deliver, current } = setup(capture);
        frames.stream(live);
        await vi.advanceTimersByTimeAsync(SETTLED_FRAME_DELAY_MS);
        if (reason === 'dispose') frames.dispose();
        else current.mockReturnValue(false);
        finish(sharp);
        await vi.advanceTimersByTimeAsync(SETTLED_FRAME_DELAY_MS);
        frames.stream(changed);
        expect(deliver).toHaveBeenCalledExactlyOnceWith(live);
        expect(capture).toHaveBeenCalledTimes(1);
    });

    it('cancels queued capture immediately on detach', async () => {
        const { frames, capture } = setup();
        frames.stream(live);
        frames.dispose();
        expect(vi.getTimerCount()).toBe(0);
        await vi.advanceTimersByTimeAsync(SETTLED_FRAME_DELAY_MS);
        expect(capture).not.toHaveBeenCalled();
    });

    it('keeps live output after failure without a retry loop', async () => {
        const capture = vi.fn(async (): Promise<Buffer> => { throw new Error('Session closed'); });
        const { frames, deliver } = setup(capture);
        frames.stream(live);
        await vi.advanceTimersByTimeAsync(SETTLED_FRAME_DELAY_MS * 5);
        expect(capture).toHaveBeenCalledTimes(1);
        frames.stream(changed);
        await vi.advanceTimersByTimeAsync(SETTLED_FRAME_DELAY_MS);
        expect(capture).toHaveBeenCalledTimes(2);
        expect(deliver.mock.calls.map(([data]) => data)).toEqual([live, changed]);
    });
});

function quantizationWeight(data: Buffer): number {
    const marker = data.indexOf(Buffer.from([0xff, 0xdb]));
    if (marker < 0) throw new Error('JPEG has no quantization table');
    return data.subarray(marker + 5, marker + 69).reduce((sum, value) => sum + value, 0);
}

it('publishes one sharper real phone frame at 2x, then resumes live and settles without looping', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'sage-settled-test-'));
    const service = new BrowserService(directory, () => {});
    const frames: ScreencastFrame[] = [];
    const viewer = (frame: ScreencastFrame) => { if (frame.width === 402 && frame.height === 651) frames.push(frame); };
    let detach = () => {};
    const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
    const until = async (predicate: () => boolean) => {
        const deadline = Date.now() + 5000;
        while (!predicate() && Date.now() < deadline) await delay(25);
        expect(predicate()).toBe(true);
    };
    try {
        await service.dispatch('settled', { op: 'evaluate', fn: `() => {
            document.body.innerHTML = '<h1>Shared browser quality check</h1><p>Sharp text after motion settles.</p>';
            document.body.style.cssText = 'font:16px system-ui;margin:20px;background:#121426;color:#f0f0fa';
        }` });
        detach = await service.attachViewer('settled', viewer, () => {});
        await service.dispatchForViewer('settled', viewer, { op: 'claimViewport', width: 402, height: 651 });
        await until(() => frames.length >= 2 && quantizationWeight(frames.at(-1)!.data) < quantizationWeight(frames[0].data));
        const liveWeight = quantizationWeight(frames[0].data);
        const sharpWeight = quantizationWeight(frames.at(-1)!.data);
        const settledCount = frames.length;
        await delay(SETTLED_FRAME_DELAY_MS * 4);
        expect(frames.length).toBe(settledCount);
        await service.dispatch('settled', { op: 'evaluate', fn: `() => { document.querySelector('h1').textContent = 'Changed page is live'; }` });
        await until(() => frames.slice(settledCount).some((frame) => quantizationWeight(frame.data) === liveWeight)
            && quantizationWeight(frames.at(-1)!.data) === sharpWeight);
        for (const frame of frames) expect(jpegSize(frame.data)).toEqual({ width: 804, height: 1302 });
    } finally {
        detach();
        await service.shutdown();
        rmSync(directory, { recursive: true, force: true });
    }
});
