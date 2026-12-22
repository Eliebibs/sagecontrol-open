import type { ReducerState } from './reducer/reducer';
import type { Message } from './typesMessage';

export function findOldestRetainedSequence(
    messages: Message[],
    reducerState: ReducerState,
    sequenceByMessageId: ReadonlyMap<string, number>,
): number | null {
    let oldestSequence = Number.POSITIVE_INFINITY;

    const visit = (message: Message): void => {
        const serverMessageId = reducerState.messages.get(message.id)?.realID;
        if (serverMessageId) {
            const sequence = sequenceByMessageId.get(serverMessageId);
            if (sequence !== undefined && sequence < oldestSequence) {
                oldestSequence = sequence;
            }
        }

        if (message.kind === 'tool-call') {
            for (const child of message.children) {
                visit(child);
            }
        }
    };

    for (const message of messages) {
        visit(message);
    }

    return Number.isFinite(oldestSequence) ? oldestSequence : null;
}
