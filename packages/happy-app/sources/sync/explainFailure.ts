import { formatResetTime, getUsageLimitStatus, type UsageLimitsLike } from '@/utils/sessionStatusBar';

export type FailureActionKind = 'openAgentLB' | 'switchModel' | 'resume' | 'retry' | 'openMachine';

export type FailureCause =
    | 'usage-limit'
    | 'subscription'
    | 'rate-limited'
    | 'overloaded'
    | 'model-unavailable'
    | 'auth'
    | 'machine-offline'
    | 'agent-offline'
    | 'network'
    | 'unknown';

export type FailureInput = {
    raw?: string | null;
    usageLimits?: UsageLimitsLike;
    resetAtMs?: number | null;
    presence?: 'online' | number | null;
    machineOffline?: boolean;
    socketStatus?: 'disconnected' | 'connecting' | 'connected' | 'error' | null;
    now?: number;
};

export type FailureExplanation = {
    cause: FailureCause;
    title: string;
    body: string;
    short: string;
    action?: { label: string; kind: FailureActionKind };
    resetsAtMs?: number;
};

const MAX_RAW = 400;

const USAGE_MARKERS = [
    'cooling down for quota',
    'none are selectable',
    'no available anthropic accounts',
    'usage limit reached',
    'claude ai usage limit',
    'quota exceeded',
    'pool exhausted',
    'out of extra usage',
    'weekly limit',
];
const SUBSCRIPTION_MARKERS = [
    'no safe claude subscription',
    'extra usage must be disabled',
    'subscription is available',
    'billing',
    'payment required',
    'credit balance',
];
const OVERLOADED_MARKERS = ['overloaded_error', 'overloaded', 'service unavailable'];
const MODEL_MARKERS = [
    'is not supported when using',
    'model_not_found',
    'does not exist or you do not have access',
    'unknown model',
    'model not found',
    'invalid model',
    'unsupported model',
    'model is not available',
];
const AUTH_MARKERS = [
    'authentication_error',
    'invalid x-api-key',
    'invalid api key',
    'please run /login',
    'not logged in',
    'oauth token has expired',
    'unauthorized',
];
const NETWORK_MARKERS = [
    'econnrefused',
    'econnreset',
    'etimedout',
    'enotfound',
    'eai_again',
    'socket hang up',
    'fetch failed',
    'network error',
    'network request failed',
    'timed out',
    'timeout',
    'failed to fetch',
];

function clean(raw: string): string {
    // eslint-disable-next-line no-control-regex
    return raw.replace(/\u001b\[[0-9;]*[A-Za-z]/g, '').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
}

function includesAny(haystack: string, markers: string[]): boolean {
    return markers.some((m) => haystack.includes(m));
}

function windowName(id: string, label?: string): string {
    if (id === 'five_hour') return '5-hour';
    if (id === 'seven_day') return 'weekly';
    if (id.startsWith('seven_day_')) return `weekly ${id.slice('seven_day_'.length).replace(/_/g, ' ')}`;
    const text = (label ?? id).replace(/_/g, ' ').trim();
    return text || 'usage';
}

export function parseRetryAfterSeconds(text: string): number | null {
    const m = text.match(/(?:try again in|retry[- ]after:?|retrying in|wait)\s*(\d+(?:\.\d+)?)\s*(ms|s|sec|secs|seconds?|m|min|minutes?)?/i);
    if (!m) return null;
    const value = parseFloat(m[1]);
    const unit = (m[2] ?? 's').toLowerCase();
    const seconds = unit === 'ms' ? value / 1000 : unit.startsWith('m') && unit !== 'ms' ? value * 60 : value;
    return Math.max(1, Math.ceil(seconds));
}

function formatWait(seconds: number): string {
    if (seconds < 90) return `${seconds}s`;
    return `${Math.ceil(seconds / 60)} min`;
}

function usageExplanation(name: string | null, resetsAtMs: number | null): FailureExplanation {
    const at = resetsAtMs !== null ? formatResetTime(resetsAtMs) : null;
    const scope = name ? `Your ${name} limit is used up.` : 'Your plan limit is used up.';
    return {
        cause: 'usage-limit',
        title: at ? `Out of Claude usage until ${at}` : 'Out of Claude usage',
        body: `${scope} Switch model or wait for the reset.`,
        short: at ? `out of usage · resets ${at}` : 'out of usage',
        action: { label: 'Switch model', kind: 'switchModel' },
        ...(resetsAtMs !== null ? { resetsAtMs } : {}),
    };
}

export function explainFailure(input: FailureInput): FailureExplanation {
    const now = input.now ?? Date.now();
    const raw = input.raw ? clean(input.raw) : '';
    const lower = raw.toLowerCase();

    const closed = input.usageLimits?.windows?.find(
        (w) => getUsageLimitStatus(w) === 'rejected' && (typeof w.resetsAt !== 'number' || w.resetsAt > now),
    );
    if (closed) {
        const resets = typeof closed.resetsAt === 'number' ? closed.resetsAt : input.resetAtMs ?? null;
        return usageExplanation(windowName(closed.id, closed.label), resets);
    }

    if (includesAny(lower, SUBSCRIPTION_MARKERS)) {
        return {
            cause: 'subscription',
            title: 'No usable Claude subscription',
            body: 'agent-lb has no subscription it can safely use for this request. Check your accounts in agent-lb.',
            short: 'no usable subscription',
            action: { label: 'Open agent-lb', kind: 'openAgentLB' },
        };
    }
    if (includesAny(lower, MODEL_MARKERS)) {
        return {
            cause: 'model-unavailable',
            title: 'That model is not available',
            body: 'The selected model cannot run on this account. Pick another in the model picker.',
            short: 'model unavailable',
            action: { label: 'Switch model', kind: 'switchModel' },
        };
    }
    if (includesAny(lower, USAGE_MARKERS)) {
        return usageExplanation(null, input.resetAtMs ?? null);
    }
    if (/rate_limit_error|\b(?:http\s*)?429\b|too many requests|rate limit/.test(lower)) {
        const secs = parseRetryAfterSeconds(raw);
        if (input.resetAtMs && input.resetAtMs > now && secs === null) {
            return usageExplanation(null, input.resetAtMs);
        }
        const wait = secs !== null ? formatWait(secs) : null;
        return {
            cause: 'rate-limited',
            title: 'Rate limited',
            body: wait ? `Too many requests too fast. Try again in ${wait}.` : 'Too many requests too fast. Try again in a minute.',
            short: wait ? `rate limited · retry in ${wait}` : 'rate limited',
            action: { label: 'Retry', kind: 'retry' },
        };
    }
    if (includesAny(lower, OVERLOADED_MARKERS) || /\b(?:http\s*)?529\b/.test(lower)) {
        return {
            cause: 'overloaded',
            title: 'Claude is overloaded',
            body: 'The provider is busy, not your account. Try again shortly or switch model.',
            short: 'provider overloaded',
            action: { label: 'Retry', kind: 'retry' },
        };
    }
    if (includesAny(lower, AUTH_MARKERS) || /\b(?:http\s*)?401\b/.test(lower)) {
        return {
            cause: 'auth',
            title: 'Claude sign-in expired',
            body: 'The agent is not signed in to Claude. Reconnect the account in agent-lb.',
            short: 'sign-in expired',
            action: { label: 'Open agent-lb', kind: 'openAgentLB' },
        };
    }
    if (/\b(?:http\s*)?403\b|forbidden/.test(lower)) {
        return {
            cause: 'subscription',
            title: 'Claude refused this request',
            body: 'Your account was refused access. Check your accounts in agent-lb.',
            short: 'request refused',
            action: { label: 'Open agent-lb', kind: 'openAgentLB' },
        };
    }

    if (input.machineOffline) {
        return {
            cause: 'machine-offline',
            title: 'Your machine is offline',
            body: 'The computer running this agent is not reachable. Wake it or check its connection, and your message will deliver.',
            short: 'machine offline · message waiting',
            action: { label: 'Open machine', kind: 'openMachine' },
        };
    }
    if (input.socketStatus && input.socketStatus !== 'connected') {
        return {
            cause: 'network',
            title: 'Not connected to the relay',
            body: 'This device lost its connection. Your message will send when it reconnects.',
            short: 'reconnecting',
        };
    }
    if (input.presence !== undefined && input.presence !== null && input.presence !== 'online') {
        return {
            cause: 'agent-offline',
            title: 'This agent is offline',
            body: 'The agent process is not running. Resume it to deliver your message.',
            short: 'agent offline · message waiting',
            action: { label: 'Resume', kind: 'resume' },
        };
    }
    if (raw && includesAny(lower, NETWORK_MARKERS)) {
        return {
            cause: 'network',
            title: 'Network problem',
            body: 'The request could not reach the provider. Check the connection and retry.',
            short: 'network problem',
            action: { label: 'Retry', kind: 'retry' },
        };
    }

    const shown = raw.length > MAX_RAW ? `${raw.slice(0, MAX_RAW)}…` : raw;
    return {
        cause: 'unknown',
        title: 'Something went wrong',
        body: shown || 'No error details were reported.',
        short: shown ? 'error' : 'no response yet',
    };
}
