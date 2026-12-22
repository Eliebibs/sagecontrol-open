import { Modal } from '@/modal';
import { FeedbackSheet } from './FeedbackSheet';
import { assembleStateBundle, captureScreenshot } from './feedbackState';
import {
    submitFeedback,
    flushQueue,
    queueLength,
    clearQueue,
    readQueue,
    feedbackBaseUrl,
    feedbackToken,
    type FeedbackDraft,
} from './feedbackClient';

export type ToastTone = 'success' | 'queued' | 'error';
export interface FeedbackToastMsg { id: number; message: string; tone: ToastTone }

let toastSeq = 0;
const toastListeners = new Set<(t: FeedbackToastMsg) => void>();

export function showFeedbackToast(message: string, tone: ToastTone = 'success'): void {
    const msg: FeedbackToastMsg = { id: ++toastSeq, message, tone };
    for (const fn of toastListeners) {
        try { fn(msg); } catch {  }
    }
}

export function subscribeFeedbackToast(fn: (t: FeedbackToastMsg) => void): () => void {
    toastListeners.add(fn);
    return () => toastListeners.delete(fn);
}

export async function openFeedback(): Promise<string> {
    const state = assembleStateBundle();
    const screenshot = await captureScreenshot();
    return Modal.show({ component: FeedbackSheet, props: { screenshot, state } });
}

export async function submitAndToast(draft: FeedbackDraft): Promise<{ ok: boolean; queued: boolean }> {
    const res = await submitFeedback(draft);
    if (res.ok) {
        showFeedbackToast('Feedback sent', 'success');
    } else if (res.reason === 'auth') {
        showFeedbackToast('Saved locally — this build is not authorised to send', 'error');
    } else if (res.queued) {
        showFeedbackToast("Saved — we'll retry when the service is back", 'queued');
    } else {
        showFeedbackToast('Could not send feedback', 'error');
    }
    return { ok: res.ok, queued: res.queued };
}

if (typeof globalThis !== 'undefined') {
    (globalThis as Record<string, unknown>).__sageFeedback = {
        open: openFeedback,
        capture: captureScreenshot,
        state: assembleStateBundle,
        submit: submitFeedback,
        submitAndToast,
        flush: flushQueue,
        queueLength,
        readQueue,
        clearQueue,
        baseUrl: feedbackBaseUrl,
        token: feedbackToken,
    };
}
