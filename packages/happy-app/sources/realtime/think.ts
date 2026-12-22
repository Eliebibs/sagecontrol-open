import { TokenStorage } from '@/auth/tokenStorage';
import { fetchThink } from '@/sync/apiVoice';
import { THINK_QUESTION_MAX_CHARS, THINK_CONTEXT_MAX_CHARS } from '@slopus/happy-wire';

export interface ThinkResult {
    ok: boolean;
    message: string;
    [key: string]: unknown;
}

export async function think(options: { question: string; context?: string }): Promise<ThinkResult> {
    const question = (options.question ?? '').trim().slice(0, THINK_QUESTION_MAX_CHARS);
    if (!question) return { ok: false, message: 'Ask me an actual question to think about.' };
    const context = (options.context ?? '').trim().slice(0, THINK_CONTEXT_MAX_CHARS);

    const credentials = await TokenStorage.getCredentials();
    if (!credentials) {
        return { ok: false, message: 'I cannot reach the thinking tier — not signed in.' };
    }

    const started = Date.now();
    const result = await fetchThink(credentials, { question, ...(context ? { context } : {}) });
    const elapsedMs = Date.now() - started;

    if (!result.ok || !result.answer) {
        return { ok: false, message: result.error ?? 'Thinking failed — answer from what you know.', elapsedMs };
    }
    return { ok: true, message: result.answer, elapsedMs };
}
