import { randomUUID } from 'node:crypto';
import {
    BrowserLoginsParamsSchema, BrowserLoginSummarySchema, BrowserLoginProfileSchema,
    type BrowserLoginJob, type BrowserLoginProfile, type BrowserLoginsResult,
} from '@slopus/happy-wire';
import { discoverBrowserProfiles } from '@/commands/browserImportCookies';
import { runLoginImport, publicImportError, type LoginImportSelection } from './login-import-runner';

const JOB_TTL_MS = 10 * 60_000;
const MAX_JOBS = 32;
interface StoredJob { job: BrowserLoginJob; expiresAt: number; applyId?: string }
export interface LoginControlDependencies {
    profiles: () => BrowserLoginProfile[];
    run: (selection: LoginImportSelection) => Promise<unknown>;
    now?: () => number;
}

function listProfiles(): BrowserLoginProfile[] {
    return discoverBrowserProfiles().map((profile) => ({
        browser: profile.browser.kind, browserLabel: profile.browser.label,
        profileId: profile.id, profileLabel: profile.label,
    }));
}

export function createBrowserLoginsHandler(
    dependencies: LoginControlDependencies = { profiles: listProfiles, run: runLoginImport },
): (raw: unknown) => Promise<BrowserLoginsResult> {
    const jobs = new Map<string, StoredJob>();
    const now = dependencies.now ?? Date.now;
    const snapshot = (job: BrowserLoginJob): BrowserLoginJob => ({ ...job, ...(job.summary ? { summary: { ...job.summary } } : {}) });
    const sweep = () => {
        for (const [id, item] of jobs) if (item.expiresAt <= now()) jobs.delete(id);
    };
    const begin = (selection: LoginImportSelection): StoredJob => {
        const item: StoredJob = {
            job: { id: randomUUID(), kind: selection.apply ? 'apply' : 'preview', status: 'running', browser: selection.browser, profileId: selection.profileId },
            expiresAt: now() + JOB_TTL_MS,
        };
        jobs.set(item.job.id, item);
        void Promise.resolve().then(() => dependencies.run(selection)).then((result) => {
            item.job.summary = BrowserLoginSummarySchema.parse(result);
            item.job.status = 'complete';
        }).catch((error: unknown) => {
            item.job.status = 'error';
            item.job.error = publicImportError(error);
        });
        return item;
    };

    return async (raw: unknown): Promise<BrowserLoginsResult> => {
        sweep();
        const parsed = BrowserLoginsParamsSchema.safeParse(raw);
        if (!parsed.success) return { ok: false, error: 'Invalid cookie connection request; select a profile and explicitly confirm imports' };
        const params = parsed.data;
        if (params.op === 'status') {
            const item = jobs.get(params.requestId);
            return item ? { ok: true, job: snapshot(item.job) } : { ok: false, error: 'This cookie preview expired. Preview the selected profile again.' };
        }
        if (params.op === 'list') {
            try {
                const active = [...jobs.values()].find((item) => item.job.status === 'running');
                return { ok: true, profiles: BrowserLoginProfileSchema.array().parse(dependencies.profiles()),
                    ...(active ? { job: snapshot(active.job) } : {}) };
            }
            catch { return { ok: false, error: 'Browser cookie connection requires a readable supported profile on a macOS host.' }; }
        }
        if (params.op === 'apply') {
            const preview = jobs.get(params.previewId);
            if (!preview || preview.job.kind !== 'preview' || preview.job.status !== 'complete'
                || preview.job.browser !== params.browser || preview.job.profileId !== params.profileId) {
                return { ok: false, error: 'Preview and confirm this exact browser profile before importing its cookies.' };
            }
            const applied = preview.applyId && jobs.get(preview.applyId);
            if (applied) return { ok: true, job: snapshot(applied.job) };
        }
        if (jobs.size >= MAX_JOBS) return { ok: false, error: 'Too many cookie previews. Wait a few minutes and try again.' };
        if ([...jobs.values()].some((item) => item.job.status === 'running')) return { ok: false, error: 'A cookie connection is already running. Finish its host permission prompt first.' };
        try {
            const exists = dependencies.profiles().some((profile) => profile.browser === params.browser && profile.profileId === params.profileId);
            if (!exists) return { ok: false, error: 'That browser profile is no longer available. Refresh the profile list.' };
        } catch { return { ok: false, error: 'Could not list supported browser profiles on the host.' }; }
        const item = begin({ browser: params.browser, profileId: params.profileId, apply: params.op === 'apply' });
        if (params.op === 'apply') jobs.get(params.previewId)!.applyId = item.job.id;
        return { ok: true, job: snapshot(item.job) };
    };
}
