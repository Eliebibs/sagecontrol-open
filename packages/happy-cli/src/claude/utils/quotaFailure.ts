export type QuotaFailure = {
    message: string;
    resetAt?: number;
};

const MAX_DETAIL = 400;

const QUOTA_MARKERS = [
    'rate_limit_error',
    'cooling down for quota',
    'none are selectable',
    'no available anthropic accounts',
    'usage limit reached',
    'quota exceeded',
    'pool exhausted',
];

const RESET_AT_PATTERN = /reset(?:s)?\s+at\s+([0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(?:\.[0-9]+)?(?:Z|[+-][0-9]{2}:?[0-9]{2})?)/i;

function clean(raw: string): string {
    return raw
        .replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}

function parseResetAt(detail: string): number | undefined {
    const match = detail.match(RESET_AT_PATTERN);
    if (!match) {
        return undefined;
    }
    const parsed = Date.parse(match[1]);
    if (Number.isNaN(parsed)) {
        return undefined;
    }
    const seconds = Math.floor(parsed / 1000);
    return seconds > Math.floor(Date.now() / 1000) ? seconds : undefined;
}

export function parseQuotaFailure(error: unknown): QuotaFailure | null {
    if (!(error instanceof Error)) {
        return null;
    }
    const detail = clean(error.message);
    if (!detail) {
        return null;
    }
    const haystack = detail.toLowerCase();
    const matched = QUOTA_MARKERS.some((marker) => haystack.includes(marker))
        || /\b(?:http\s*)?429\b/.test(haystack);
    if (!matched) {
        return null;
    }
    const resetAt = parseResetAt(detail);
    const message = detail.length > MAX_DETAIL ? `${detail.slice(0, MAX_DETAIL)}…` : detail;
    return resetAt !== undefined ? { message, resetAt } : { message };
}
