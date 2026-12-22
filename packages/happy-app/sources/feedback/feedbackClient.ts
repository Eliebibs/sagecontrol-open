export interface FeedbackDraft {
    notes: string;
    screenshot: string | null;
    state: unknown;
    createdAt?: number;
}

const QUEUE_KEY = 'sagecontrol.feedback.queue';

export function feedbackBaseUrl(): string {
    const runtime = (globalThis as any).__sageFeedbackBaseUrl;
    if (typeof runtime === 'string' && runtime) return runtime;
    return (
        (typeof process !== 'undefined' && process.env?.EXPO_PUBLIC_FEEDBACK_URL) ||
        'http://localhost:4477'
    );
}

export function feedbackToken(): string | null {
    return (globalThis as any).__sageFeedbackToken || null;
}

let memoryQueue: FeedbackDraft[] = [];

function hasLocalStorage(): boolean {
    try {
        return typeof localStorage !== 'undefined' && localStorage !== null;
    } catch {
        return false;
    }
}

export function readQueue(): FeedbackDraft[] {
    if (!hasLocalStorage()) return [...memoryQueue];
    try {
        const raw = localStorage.getItem(QUEUE_KEY);
        return raw ? (JSON.parse(raw) as FeedbackDraft[]) : [];
    } catch {
        return [];
    }
}

function writeQueue(items: FeedbackDraft[]): void {
    if (!hasLocalStorage()) {
        memoryQueue = [...items];
        return;
    }
    try {
        localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
    } catch {
        memoryQueue = items.slice(-5);
    }
}

function enqueue(draft: FeedbackDraft): void {
    writeQueue([...readQueue(), draft]);
}

export type FeedbackFailure = 'auth' | 'offline';

class FeedbackAuthError extends Error {}

async function postOne(draft: FeedbackDraft, timeoutMs = 8000): Promise<string> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const token = feedbackToken();
        const session = token || (globalThis as any).__sageFeedbackBaseUrl
            ? null : (await import('../auth/AuthContext')).getCurrentAuth()?.credentials;
        const owner = session?.token;
        const url = owner ? (await import('../sync/serverConfig')).getServerUrl() + '/v1/owner/feedback'
            : feedbackBaseUrl() + '/feedback';
        const res = await fetch(url, {
            redirect: 'error',
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(owner ? { Authorization: 'Bearer ' + owner } : {}),
                ...(token ? { 'x-feedback-token': token } : {}),
            },
            body: JSON.stringify({
                notes: draft.notes ?? '',
                screenshot: draft.screenshot ?? null,
                state: draft.state ?? {},
                createdAt: draft.createdAt ?? Date.now(),
            }),
            signal: controller.signal,
        });
        if (res.status === 401 || res.status === 403) {
            throw new FeedbackAuthError(`feedback POST ${res.status}`);
        }
        if (!res.ok) throw new Error(`feedback POST ${res.status}`);
        const body = await res.json();
        return body.id as string;
    } finally {
        clearTimeout(timer);
    }
}

export async function flushQueue(): Promise<{ delivered: number; remaining: number }> {
    let items = readQueue();
    let delivered = 0;
    while (items.length > 0) {
        try {
            await postOne(items[0]);
            items = items.slice(1);
            writeQueue(items);
            delivered += 1;
        } catch {
            break;
        }
    }
    return { delivered, remaining: readQueue().length };
}

export async function submitFeedback(
    draft: FeedbackDraft,
): Promise<{
    ok: boolean;
    id?: string;
    queued: boolean;
    flushedRemaining: number;
    reason?: FeedbackFailure;
}> {
    const flush = await flushQueue();
    try {
        const id = await postOne(draft);
        return { ok: true, id, queued: false, flushedRemaining: flush.remaining };
    } catch (e) {
        enqueue(draft);
        return {
            ok: false,
            queued: true,
            flushedRemaining: readQueue().length,
            reason: e instanceof FeedbackAuthError ? 'auth' : 'offline',
        };
    }
}

export function queueLength(): number {
    return readQueue().length;
}

export function clearQueue(): void {
    writeQueue([]);
}
