export type OpenAIFailureCause = 'openaiCredits' | 'openaiRateLimit' | 'openaiAuth';

export const OPENAI_FAILURE_KEY = {
    openaiCredits: 'errors.openaiCredits',
    openaiRateLimit: 'errors.openaiRateLimit',
    openaiAuth: 'errors.openaiAuth',
} as const satisfies Record<OpenAIFailureCause, string>;

function errorFields(body: string): { type: string; code: string } {
    try {
        const err = (JSON.parse(body) as { error?: { type?: unknown; code?: unknown } } | null)?.error;
        return { type: String(err?.type ?? ''), code: String(err?.code ?? '') };
    } catch {
        return { type: '', code: '' };
    }
}

export function classifyOpenAIHttpFailure(status: number, body: string): OpenAIFailureCause | null {
    const { type, code } = errorFields(body);
    if (type === 'insufficient_quota' || code === 'credit_balance_exhausted' || code === 'insufficient_quota') return 'openaiCredits';
    if (status === 429) return 'openaiRateLimit';
    if (status === 401 || status === 403) return 'openaiAuth';
    return null;
}

export class RealtimeHttpError extends Error {
    readonly isRealtimeHttpError = true;
    readonly openaiCause: OpenAIFailureCause | null;
    constructor(readonly status: number, body: string) {
        super(`Realtime SDP exchange failed: ${status}`);
        Object.setPrototypeOf(this, RealtimeHttpError.prototype);
        this.openaiCause = classifyOpenAIHttpFailure(status, body);
    }
}

export function openAIFailureCauseOf(e: unknown): OpenAIFailureCause | null {
    let cur: unknown = e;
    for (let i = 0; i < 3 && cur && typeof cur === 'object'; i++) {
        const c = (cur as { openaiCause?: unknown }).openaiCause;
        if (c === 'openaiCredits' || c === 'openaiRateLimit' || c === 'openaiAuth') return c;
        cur = (cur as { cause_?: unknown }).cause_;
    }
    return null;
}
