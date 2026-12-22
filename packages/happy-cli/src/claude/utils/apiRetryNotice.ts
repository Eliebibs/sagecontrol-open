export type ApiRetryInfo = {
    attempt: number;
    max_retries: number;
    retry_delay_ms: number;
    error_status: number | null;
    error?: string;
};

function describeCause(info: ApiRetryInfo): string {
    if (info.error_status === 429 || info.error === 'rate_limit') return 'Claude is rate-limited (429)';
    if (info.error_status === 529 || info.error === 'overloaded') return 'Claude is overloaded (529)';
    if (info.error_status === null) return 'Claude API is not responding';
    return `Claude API returned an error (${info.error_status})`;
}

function formatDelay(ms: number): string {
    const seconds = Math.max(1, Math.round(ms / 1000));
    return seconds < 60 ? `${seconds}s` : `${Math.round(seconds / 60)}m`;
}

export function apiRetryNotice(info: ApiRetryInfo, isFirstInBurst: boolean): string | null {
    const cause = describeCause(info);
    if (isFirstInBurst) {
        return `${cause}. Retrying automatically: attempt ${info.attempt} of ${info.max_retries}, next try in ${formatDelay(info.retry_delay_ms)}. Press Stop to give up.`;
    }
    if (info.attempt >= info.max_retries) {
        return `${cause}. Still failing, so this is the last retry, in ${formatDelay(info.retry_delay_ms)}.`;
    }
    return null;
}

export function createApiRetryNotifier(emit: (message: string) => void) {
    let inBurst = false;
    return {
        onRetry(info: ApiRetryInfo) {
            const notice = apiRetryNotice(info, !inBurst);
            inBurst = true;
            if (notice) emit(notice);
        },
        reset() {
            inBurst = false;
        },
    };
}
