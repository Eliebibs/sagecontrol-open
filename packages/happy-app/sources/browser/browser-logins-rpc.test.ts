import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BrowserLoginJob, BrowserLoginProfile } from '@slopus/happy-wire';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/sync/apiSocket', () => ({ apiSocket: { machineRPC: rpc } }));

import { applyBrowserLoginPreview, browserLoginsRPC, waitForBrowserLoginJob } from './browser-logins-rpc';

const profile: BrowserLoginProfile = { browser: 'chrome', browserLabel: 'Chrome', profileId: 'Profile 1', profileLabel: 'Work' };
const preview: BrowserLoginJob = {
    id: 'preview-1', kind: 'preview', status: 'complete', browser: 'chrome', profileId: 'Profile 1',
    summary: { importable: 12, skipped: 2 },
};

beforeEach(() => { vi.useFakeTimers(); rpc.mockReset(); });
afterEach(() => vi.useRealTimers());

describe('browser login consent boundary', () => {
    it('only lists profiles until another explicit operation is requested', async () => {
        rpc.mockResolvedValue({ ok: true, profiles: [profile] });
        expect(await browserLoginsRPC('host-1', { op: 'list' })).toEqual({ ok: true, profiles: [profile] });
        expect(rpc).toHaveBeenCalledExactlyOnceWith('host-1', 'browser-logins', { op: 'list' });
    });

    it('includes the exact successful preview and explicit confirmation when applying', async () => {
        rpc.mockResolvedValue({ ok: true });
        await applyBrowserLoginPreview('host-1', profile, preview);
        expect(rpc).toHaveBeenCalledExactlyOnceWith('host-1', 'browser-logins', {
            op: 'apply', previewId: 'preview-1', browser: 'chrome', profileId: 'Profile 1', confirm: true,
        });
    });

    it.each([
        { ...preview, profileId: 'Default' },
        { ...preview, status: 'running' as const },
        { ...preview, kind: 'apply' as const },
        { ...preview, summary: { importable: 0, skipped: 2 } },
    ])('refuses a different, unfinished, reused or empty preview', async (invalid) => {
        expect((await applyBrowserLoginPreview('host-1', profile, invalid)).ok).toBe(false);
        expect(rpc).not.toHaveBeenCalled();
    });

    it('turns transport or invalid responses into visible errors', async () => {
        rpc.mockRejectedValueOnce(new Error('Host offline')).mockResolvedValueOnce({ profiles: [] });
        expect(await browserLoginsRPC('host-1', { op: 'list' })).toEqual({ ok: false, error: 'Host offline' });
        expect((await browserLoginsRPC('host-1', { op: 'list' })).ok).toBe(false);
    });
});

describe('browser login job polling', () => {
    it('recovers a running confirmed import from list using status only', async () => {
        const running: BrowserLoginJob = { ...preview, id: 'apply-1', kind: 'apply', status: 'running' };
        const complete = { ...running, status: 'complete' as const };
        rpc.mockResolvedValueOnce({ ok: true, profiles: [profile], job: running }).mockResolvedValueOnce({ ok: true, job: complete });
        const listed = await browserLoginsRPC('host-1', { op: 'list' });
        const result = waitForBrowserLoginJob('host-1', listed.job!, new AbortController().signal);
        await vi.advanceTimersByTimeAsync(1000);
        expect(await result).toEqual(complete);
        expect(rpc.mock.calls.map((call) => call[2])).toEqual([{ op: 'list' }, { op: 'status', requestId: 'apply-1' }]);
    });

    it('polls the same preview until completion without starting an import', async () => {
        rpc.mockResolvedValue({ ok: true, job: preview });
        const result = waitForBrowserLoginJob('host-1', { ...preview, status: 'running' }, new AbortController().signal);
        await vi.advanceTimersByTimeAsync(1000);
        expect(await result).toEqual(preview);
        expect(rpc).toHaveBeenCalledExactlyOnceWith('host-1', 'browser-logins', { op: 'status', requestId: preview.id });
    });

    it('aborts an unmounted sheet before the next poll and clears its timer', async () => {
        const controller = new AbortController();
        const result = waitForBrowserLoginJob('host-1', { ...preview, status: 'running' }, controller.signal);
        const rejected = expect(result).rejects.toMatchObject({ name: 'AbortError' });
        controller.abort();
        await rejected;
        await vi.advanceTimersByTimeAsync(5000);
        expect(rpc).not.toHaveBeenCalled();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('stops waiting immediately when an in-flight poll cannot be cancelled remotely', async () => {
        rpc.mockReturnValue(new Promise(() => {}));
        const controller = new AbortController();
        const result = waitForBrowserLoginJob('host-1', { ...preview, status: 'running' }, controller.signal);
        const rejected = expect(result).rejects.toMatchObject({ name: 'AbortError' });
        await vi.advanceTimersByTimeAsync(1000);
        controller.abort();
        await rejected;
        expect(rpc).toHaveBeenCalledTimes(1);
    });

    it('refuses a status result for a different profile or job', async () => {
        rpc.mockResolvedValue({ ok: true, job: { ...preview, profileId: 'Default' } });
        const result = waitForBrowserLoginJob('host-1', { ...preview, status: 'running' }, new AbortController().signal);
        const rejected = expect(result).rejects.toThrow('different login job');
        await vi.advanceTimersByTimeAsync(1000);
        await rejected;
    });
});
