import {
    BROWSER_LOGINS_RPC_METHOD, BrowserLoginsResultSchema,
    type BrowserLoginJob, type BrowserLoginProfile, type BrowserLoginsParams, type BrowserLoginsResult,
} from '@slopus/happy-wire';

import { apiSocket } from '@/sync/apiSocket';

const JOB_POLL_INTERVAL_MS = 1000;
const JOB_POLL_TIMEOUT_MS = 5 * 60 * 1000;

export async function browserLoginsRPC(machineId: string, params: BrowserLoginsParams): Promise<BrowserLoginsResult> {
    try {
        const response = await apiSocket.machineRPC<unknown, BrowserLoginsParams>(machineId, BROWSER_LOGINS_RPC_METHOD, params);
        const parsed = BrowserLoginsResultSchema.safeParse(response);
        return parsed.success ? parsed.data : { ok: false, error: 'The host returned an invalid browser-login response.' };
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : 'Could not reach the browser host.' };
    }
}

export async function applyBrowserLoginPreview(
    machineId: string,
    profile: BrowserLoginProfile,
    preview: BrowserLoginJob,
): Promise<BrowserLoginsResult> {
    if (preview.kind !== 'preview' || preview.status !== 'complete' || !preview.summary?.importable
        || preview.browser !== profile.browser || preview.profileId !== profile.profileId) {
        return { ok: false, error: 'Preview this profile before connecting its logins.' };
    }
    return browserLoginsRPC(machineId, {
        op: 'apply', previewId: preview.id, browser: profile.browser, profileId: profile.profileId, confirm: true,
    });
}

function cancelled(): Error {
    const error = new Error('Stopped waiting for the browser-login job.');
    error.name = 'AbortError';
    return error;
}

function untilAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
    if (signal.aborted) return Promise.reject(cancelled());
    return new Promise((resolve, reject) => {
        const abort = () => reject(cancelled());
        signal.addEventListener('abort', abort, { once: true });
        promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    });
}

function pause(signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        if (signal.aborted) { reject(cancelled()); return; }
        const abort = () => { clearTimeout(timer); reject(cancelled()); };
        const timer = setTimeout(() => { signal.removeEventListener('abort', abort); resolve(); }, JOB_POLL_INTERVAL_MS);
        signal.addEventListener('abort', abort, { once: true });
    });
}

export async function waitForBrowserLoginJob(
    machineId: string,
    initial: BrowserLoginJob,
    signal: AbortSignal,
): Promise<BrowserLoginJob> {
    const started = Date.now();
    let job = initial;
    while (job.status === 'running') {
        if (signal.aborted) throw cancelled();
        if (Date.now() - started > JOB_POLL_TIMEOUT_MS) {
            throw new Error('Still waiting for the host. Check its Keychain prompt, then check status again.');
        }
        await pause(signal);
        const result = await untilAborted(browserLoginsRPC(machineId, { op: 'status', requestId: initial.id }), signal);
        if (!result.ok || !result.job) throw new Error(result.error ?? 'The host did not return a login job.');
        job = result.job;
        if (job.id !== initial.id || job.kind !== initial.kind || job.browser !== initial.browser || job.profileId !== initial.profileId) {
            throw new Error('The host returned a different login job. Nothing else will be applied.');
        }
    }
    if (signal.aborted) throw cancelled();
    return job;
}
