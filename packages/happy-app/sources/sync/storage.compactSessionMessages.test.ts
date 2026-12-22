import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createReducer } from './reducer/reducer';
import { findOldestRetainedSequence } from './sessionPaginationCursor';
import { MAX_MESSAGES_PER_SESSION } from './sessionMessagesCap';
import type { Message } from './typesMessage';

vi.mock('react-native-mmkv', () => ({
    MMKV: class {
        getString(): undefined {
            return undefined;
        }

        set(): void {}

        delete(): void {}
    },
}));

vi.mock('react-native', () => ({
    Platform: { OS: 'web' },
}));
vi.mock('./sync', () => ({ sync: {} }));
vi.mock('@/components/tools/knownTools', () => ({ isMutableTool: () => false }));
vi.mock('@/text', () => ({ t: (key: string) => key }));
vi.mock('@/realtime/RealtimeSession', () => ({
    getCurrentRealtimeSessionId: () => null,
    getVoiceSession: () => null,
}));

let storage: typeof import('./storage')['storage'];

beforeAll(async () => {
    vi.stubGlobal('__DEV__', false);
    ({ storage } = await import('./storage'));
});

const SESSION_ID = 'session-with-scrollback';

function message(id: number): Message {
    return { id: `m${id}`, createdAt: id } as unknown as Message;
}

function newestFirst(count: number): { messages: Message[]; messagesMap: Record<string, Message> } {
    const messages = Array.from({ length: count }, (_, index) => message(count - index));
    return {
        messages,
        messagesMap: Object.fromEntries(messages.map((item) => [item.id, item])),
    };
}

function installSessionMessages(count: number, isLoadingOlder: boolean): Map<string, number> {
    const { messages, messagesMap } = newestFirst(count);
    const reducerState = createReducer();
    const sequenceByMessageId = new Map<string, number>();
    for (const item of messages) {
        const sequence = Number(item.id.slice(1));
        const serverMessageId = `server-${sequence}`;
        reducerState.messages.set(item.id, {
            id: item.id,
            realID: serverMessageId,
            createdAt: item.createdAt,
            role: 'agent',
            text: null,
            event: null,
            tool: null,
        });
        sequenceByMessageId.set(serverMessageId, sequence);
    }
    storage.setState({
        sessionMessages: {
            [SESSION_ID]: {
                messages,
                messagesMap,
                reducerState,
                isLoaded: true,
                hasMoreOlder: false,
                isLoadingOlder,
            },
        },
    });
    return sequenceByMessageId;
}

beforeEach(() => {
    storage.setState({ sessionMessages: {} });
});

describe('storage.compactSessionMessages', () => {
    it('retains the newest 500 messages and re-exposes older history', () => {
        const total = MAX_MESSAGES_PER_SESSION + 100;
        installSessionMessages(total, false);

        expect(storage.getState().compactSessionMessages(SESSION_ID)).toBe(true);

        const compacted = storage.getState().sessionMessages[SESSION_ID];
        expect(compacted.messages).toHaveLength(MAX_MESSAGES_PER_SESSION);
        expect(Object.keys(compacted.messagesMap)).toHaveLength(MAX_MESSAGES_PER_SESSION);
        expect(compacted.messages[0].id).toBe(`m${total}`);
        expect(compacted.messages.at(-1)?.id).toBe(`m${total - MAX_MESSAGES_PER_SESSION + 1}`);
        expect(compacted.messagesMap.m1).toBeUndefined();
        expect(compacted.hasMoreOlder).toBe(true);
    });

    it('rebases a cursor at seq 1 to the retained edge so trimmed history remains continuous', () => {
        const total = MAX_MESSAGES_PER_SESSION + 100;
        const staleCursor = 1;
        const sequenceByMessageId = installSessionMessages(total, false);

        expect(storage.getState().compactSessionMessages(SESSION_ID)).toBe(true);
        const compacted = storage.getState().sessionMessages[SESSION_ID];
        const rebasedCursor = findOldestRetainedSequence(
            compacted.messages,
            compacted.reducerState,
            sequenceByMessageId,
        );

        expect(staleCursor).toBe(1);
        expect(rebasedCursor).toBe(101);

        const nextPage = Array.from({ length: total }, (_, index) => index + 1)
            .filter((sequence) => sequence < rebasedCursor!)
            .slice(-100);
        expect(nextPage).toEqual(Array.from({ length: 100 }, (_, index) => index + 1));
        expect(nextPage.at(-1)).toBe(rebasedCursor! - 1);
    });

    it('does not compact while older history is loading', () => {
        const total = MAX_MESSAGES_PER_SESSION + 100;
        installSessionMessages(total, true);
        const stateBefore = storage.getState();
        const messagesBefore = stateBefore.sessionMessages[SESSION_ID];

        expect(storage.getState().compactSessionMessages(SESSION_ID)).toBe(false);

        const stateAfter = storage.getState();
        expect(stateAfter).toBe(stateBefore);
        expect(stateAfter.sessionMessages[SESSION_ID]).toBe(messagesBefore);
        expect(messagesBefore.messages).toHaveLength(total);
        expect(messagesBefore.messagesMap.m1).toBeDefined();
        expect(messagesBefore.hasMoreOlder).toBe(false);
    });
});
