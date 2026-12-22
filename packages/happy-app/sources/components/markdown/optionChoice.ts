import type { Message } from '@/sync/typesMessage';
import { stripTimestampBlock } from '@/sync/timestampMessage';

export function optionAnswer(messages: readonly Message[], afterCreatedAt: number, items: readonly string[]): { picked: string | null; answered: boolean } {
    let reply: string | null = null;
    let replyAt = Infinity;
    for (const m of messages) {
        if (m.kind !== 'user-text' || m.createdAt <= afterCreatedAt || m.createdAt >= replyAt) continue;
        reply = m.text;
        replyAt = m.createdAt;
    }
    if (reply === null) return { picked: null, answered: false };
    const trimmed = stripTimestampBlock(reply).trim();
    return { picked: items.find((item) => item.trim() === trimmed) ?? null, answered: true };
}
