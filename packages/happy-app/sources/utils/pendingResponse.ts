import type { Message } from '@/sync/typesMessage';

export function pendingResponseSince(messages: readonly Message[] | undefined): number | null {
    for (const message of messages ?? []) {
        if (message.kind === 'user-text') return message.text.trimStart().startsWith('/') ? null : message.createdAt;
        if (message.kind === 'agent-text' || message.kind === 'tool-call') return null;
        if (message.event.type === 'turn-failed' || message.event.type === 'limit-reached'
            || message.event.type === 'message') return null;
    }
    return null;
}
