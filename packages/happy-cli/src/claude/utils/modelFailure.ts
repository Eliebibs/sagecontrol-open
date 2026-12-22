export type ModelFailure = {
    message: string;
    model?: string;
};

const MAX_DETAIL = 300;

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

const QUOTA_MARKERS = ['rate_limit_error', 'usage limit reached', 'quota exceeded', 'pool exhausted', '429'];

function clean(raw: string): string {
    return raw
        .replace(/\x1b\[[0-9;]*[A-Za-z]/g, ' ')
        .replace(/[\x00-\x1f\x7f]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function extractModel(detail: string): string | undefined {
    const match = detail.match(/[`'"]([A-Za-z0-9._:\-]+)[`'"]\s*model|model\s*[`'"]([A-Za-z0-9._:\-]+)[`'"]/);
    return match?.[1] ?? match?.[2] ?? undefined;
}

export function parseModelFailure(error: unknown): ModelFailure | null {
    if (!(error instanceof Error)) {
        return null;
    }
    const detail = clean(error.message);
    if (!detail) {
        return null;
    }
    const haystack = detail.toLowerCase();
    if (QUOTA_MARKERS.some((marker) => haystack.includes(marker))) {
        return null;
    }
    if (!MODEL_MARKERS.some((marker) => haystack.includes(marker))) {
        return null;
    }
    const model = extractModel(detail);
    const upstream = detail.length > MAX_DETAIL ? `${detail.slice(0, MAX_DETAIL)}…` : detail;
    const lead = model
        ? `The model "${model}" is not available. Pick another in the model picker.`
        : 'That model is not available. Pick another in the model picker.';
    return { message: `${lead} (${upstream})`, ...(model ? { model } : {}) };
}
