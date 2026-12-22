import type { ReducerState } from './reducer/reducer';
import { pruneReducerState } from './reducer/reducerRetention';
import type { Message } from "./typesMessage";

export const MAX_MESSAGES_PER_SESSION = 500;
export const MAX_SIDECHAIN_MESSAGES_PER_SESSION = 500;

type SidechainBudget = {
    remaining: number;
    trimmed: boolean;
};

function capMessageChildren(message: Message, budget: SidechainBudget): Message {
    if (message.kind !== 'tool-call' || message.children.length === 0) {
        return message;
    }

    const keptNewestFirst: Message[] = [];
    for (let index = message.children.length - 1; index >= 0; index--) {
        if (budget.remaining === 0) {
            budget.trimmed = true;
            break;
        }

        budget.remaining--;
        keptNewestFirst.push(capMessageChildren(message.children[index], budget));
    }

    if (!budget.trimmed && keptNewestFirst.length === message.children.length) {
        return message;
    }

    return {
        ...message,
        children: keptNewestFirst.reverse(),
    };
}

function capSidechainMessages(messages: Message[]): { messages: Message[]; trimmed: boolean } {
    const budget: SidechainBudget = {
        remaining: MAX_SIDECHAIN_MESSAGES_PER_SESSION,
        trimmed: false,
    };
    const capped = messages.map((message) => capMessageChildren(message, budget));
    return {
        messages: budget.trimmed ? capped : messages,
        trimmed: budget.trimmed,
    };
}

export function capSessionMessages(
    messages: Message[],
    messagesMap: Record<string, Message>,
    reducerState: ReducerState,
): { messages: Message[]; messagesMap: Record<string, Message>; trimmed: boolean } {
    const keptTopLevel = messages.length <= MAX_MESSAGES_PER_SESSION
        ? messages
        : messages.slice(0, MAX_MESSAGES_PER_SESSION);
    const cappedSidechains = capSidechainMessages(keptTopLevel);
    const trimmed = messages.length > MAX_MESSAGES_PER_SESSION || cappedSidechains.trimmed;

    if (!trimmed) {
        pruneReducerState(reducerState, messages);
        return { messages, messagesMap, trimmed: false };
    }

    const kept = cappedSidechains.messages;
    const keptMap: Record<string, Message> = {};
    for (const message of kept) {
        keptMap[message.id] = message;
    }
    pruneReducerState(reducerState, kept);
    return { messages: kept, messagesMap: keptMap, trimmed: true };
}

export function compactInactiveSessionMessages(input: {
    messages: Message[];
    messagesMap: Record<string, Message>;
    reducerState: ReducerState;
}): { messages: Message[]; messagesMap: Record<string, Message>; hasMoreOlder: true } | null {
    const capped = capSessionMessages(input.messages, input.messagesMap, input.reducerState);
    if (!capped.trimmed) return null;
    return {
        messages: capped.messages,
        messagesMap: capped.messagesMap,
        hasMoreOlder: true,
    };
}

export function evictSessionMessages<T>(
    sessionMessages: Record<string, T>,
    sessionId: string,
): Record<string, T> {
    if (!(sessionId in sessionMessages)) {
        return sessionMessages;
    }
    const { [sessionId]: _removed, ...remaining } = sessionMessages;
    return remaining;
}
