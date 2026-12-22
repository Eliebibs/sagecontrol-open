import type { MessageQueue2 } from './MessageQueue2';

export const QUEUED_MESSAGES_MAX = 10;
export const QUEUED_TEXT_MAX = 400;

export function queuedMessagesForState(queue: Pick<MessageQueue2<unknown>, 'list'>) {
    const items = queue.list();
    if (items.length === 0) return null;
    return items.slice(0, QUEUED_MESSAGES_MAX).map((item) => ({
        id: item.id,
        text: item.text.length > QUEUED_TEXT_MAX ? item.text.slice(0, QUEUED_TEXT_MAX) : item.text,
        createdAt: item.createdAt,
    }));
}

type RpcRegistry = { registerHandler: (method: string, handler: (params: any) => any) => void };

export function registerQueueRpcs(rpc: RpcRegistry, queue: Pick<MessageQueue2<unknown>, 'remove'>): void {
    rpc.registerHandler('queue-pull', async (params: { id?: string }) => {
        const removed = typeof params?.id === 'string' ? queue.remove(params.id) : null;
        return removed ? { ok: true, text: removed.text } : { ok: false };
    });
    rpc.registerHandler('queue-remove', async (params: { id?: string }) => {
        const removed = typeof params?.id === 'string' ? queue.remove(params.id) : null;
        return { ok: removed !== null };
    });
}
