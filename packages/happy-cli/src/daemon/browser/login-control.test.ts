import { describe, expect, it, vi } from 'vitest';
import { BrowserLoginsParamsSchema, BrowserLoginsResultSchema, type BrowserLoginProfile } from '@slopus/happy-wire';
import { createBrowserLoginsHandler } from './login-control';
import { loginImportEnvironment, parseImportSummary, publicImportError, safeImportFailure } from './login-import-runner';

const profile: BrowserLoginProfile = { browser: 'chrome', browserLabel: 'Google Chrome', profileId: 'Profile 1', profileLabel: 'Work' };
const flush = async () => { for (let index = 0; index < 5; index++) await Promise.resolve(); };

describe('browser login connection protocol', () => {
    it('lists metadata without running a preview or exposing local file paths', async () => {
        const run = vi.fn();
        const handler = createBrowserLoginsHandler({ profiles: () => [{ ...profile, cookieDatabase: '/synthetic/private-db' }], run });
        const result = await handler({ op: 'list' });
        expect(result).toEqual({ ok: true, profiles: [profile] });
        expect(run).not.toHaveBeenCalled();
        expect(BrowserLoginsResultSchema.safeParse(result).success).toBe(true);
    });

    it('returns immediately for preview and applies only after exact-profile explicit confirmation', async () => {
        let complete!: (value: unknown) => void;
        const run = vi.fn(() => new Promise((resolve) => { complete = resolve; }));
        const handler = createBrowserLoginsHandler({ profiles: () => [profile], run });
        const preview = await handler({ op: 'preview', browser: 'chrome', profileId: profile.profileId });
        expect(preview.job?.status).toBe('running');
        expect(run).toHaveBeenCalledWith({ browser: 'chrome', profileId: profile.profileId, apply: false });
        const selection = { op: 'apply', browser: 'chrome', profileId: profile.profileId, previewId: preview.job!.id };
        expect((await handler({ ...selection, confirm: true })).ok).toBe(false);
        complete({ importable: 7, skipped: 2, cookies: [{ value: 'never-cross-rpc' }] });
        await flush();
        expect((await handler({ op: 'status', requestId: preview.job!.id })).job?.summary).toEqual({ importable: 7, skipped: 2 });
        expect((await handler(selection)).ok).toBe(false);
        expect((await handler({ ...selection, confirm: false })).ok).toBe(false);
        expect((await handler({ ...selection, confirm: true, profileId: 'Other' })).ok).toBe(false);
        const applied = await handler({ ...selection, confirm: true });
        expect(applied.job?.kind).toBe('apply');
        expect(run).toHaveBeenLastCalledWith({ browser: 'chrome', profileId: profile.profileId, apply: true });
        const replay = await handler({ ...selection, confirm: true });
        expect(replay.job?.id).toBe(applied.job?.id);
        expect(run).toHaveBeenCalledTimes(2);
        complete({ importable: 7, skipped: 2, total: 9 });
        await flush();
        expect((await handler({ op: 'status', requestId: applied.job!.id })).job?.summary).toEqual({ importable: 7, skipped: 2, total: 9 });
    });

    it('rejects vanished/unknown profiles before invoking the worker', async () => {
        const run = vi.fn();
        const handler = createBrowserLoginsHandler({ profiles: () => [profile], run });
        expect((await handler({ op: 'preview', browser: 'chrome', profileId: 'Missing' })).ok).toBe(false);
        expect((await handler({ op: 'preview', browser: 'safari', profileId: 'Default' })).ok).toBe(false);
        expect(run).not.toHaveBeenCalled();
    });

    it('does not start overlapping host permission prompts and expires private preview IDs', async () => {
        let time = 0;
        const handler = createBrowserLoginsHandler({ profiles: () => [profile], run: () => new Promise(() => { }), now: () => time });
        const preview = await handler({ op: 'preview', browser: 'chrome', profileId: profile.profileId });
        expect((await handler({ op: 'preview', browser: 'chrome', profileId: profile.profileId })).ok).toBe(false);
        const recovery = await handler({ op: 'list' });
        expect(recovery.job?.id).toBe(preview.job!.id);
        expect(recovery.job?.status).toBe('running');
        time = 11 * 60_000;
        expect((await handler({ op: 'status', requestId: preview.job!.id })).ok).toBe(false);
        const otherMachine = createBrowserLoginsHandler({ profiles: () => [profile], run: vi.fn() });
        expect((await otherMachine({ op: 'status', requestId: preview.job!.id })).ok).toBe(false);
    });

    it('never forwards raw worker errors or invalid summary payloads', async () => {
        const handler = createBrowserLoginsHandler({ profiles: () => [profile], run: async () => { throw new Error('private-cookie-value'); } });
        const preview = await handler({ op: 'preview', browser: 'chrome', profileId: profile.profileId });
        await flush();
        const result = await handler({ op: 'status', requestId: preview.job!.id });
        expect(result.job?.status).toBe('error');
        expect(JSON.stringify(result)).not.toContain('private-cookie-value');
        expect((await handler({ op: 'apply', browser: 'chrome', profileId: profile.profileId, previewId: preview.job!.id, confirm: true })).ok).toBe(false);
        expect(BrowserLoginsParamsSchema.safeParse({ op: 'apply', browser: 'chrome', profileId: profile.profileId, previewId: 'x' }).success).toBe(false);
    });
});

describe('cookie import subprocess metadata boundary', () => {
    it('strips agent proxies and debug dumps while preserving the correct target home', () => {
        const env = loginImportEnvironment({ HTTPS_PROXY: 'bad', http_proxy: 'bad', ALL_PROXY: 'bad', NO_PROXY: 'bad', DEBUG: '1', NODE_DEBUG: 'child_process', PATH: '/safe', HAPPY_HOME_DIR: '/wrong' }, '/synthetic/dev');
        expect(env).toEqual({ PATH: '/safe', HAPPY_HOME_DIR: '/synthetic/dev' });
    });

    it('extracts counts and drops all other stdout fields and noise', () => {
        expect(parseImportSummary('ignored startup metadata\nSAGE_BROWSER_IMPORT_SUMMARY={"importable":3,"skipped":1,"total":4,"cookie":"private"}\n'))
            .toEqual({ importable: 3, skipped: 1, total: 4 });
        expect(() => parseImportSummary('private raw failure')).toThrow('counts summary');
        expect(() => parseImportSummary('SAGE_BROWSER_IMPORT_SUMMARY={"cookie":"private"}')).toThrow('invalid counts');
    });

    it('maps raw Keychain/SQLite errors to fixed messages without cookie/command contents', () => {
        expect(safeImportFailure('Keychain private-value -w -s secret-service', false)).not.toContain('private-value');
        expect(safeImportFailure('sqlite3 failed private-value', false)).not.toContain('private-value');
        expect(publicImportError(new Error('Could not start the host cookie importer private-value'))).not.toContain('private-value');
    });
});
