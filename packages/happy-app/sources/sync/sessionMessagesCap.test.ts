import { describe, expect, it } from 'vitest';
import { createReducer } from './reducer/reducer';
import {
    capSessionMessages,
    compactInactiveSessionMessages,
    evictSessionMessages,
    MAX_MESSAGES_PER_SESSION,
    MAX_SIDECHAIN_MESSAGES_PER_SESSION,
} from './sessionMessagesCap';
import type { Message } from './typesMessage';

function msg(id: number): Message {
    return { id: `m${id}`, createdAt: id } as unknown as Message;
}

function newestFirst(count: number): { messages: Message[]; map: Record<string, Message> } {
    const messages: Message[] = [];
    const map: Record<string, Message> = {};
    for (let i = count; i >= 1; i--) {
        const m = msg(i);
        messages.push(m);
        map[m.id] = m;
    }
    return { messages, map };
}

describe('capSessionMessages', () => {
    it('is a no-op at or under the cap (returns same references, trimmed=false)', () => {
        const { messages, map } = newestFirst(MAX_MESSAGES_PER_SESSION);
        const out = capSessionMessages(messages, map, createReducer());
        expect(out.trimmed).toBe(false);
        expect(out.messages).toBe(messages);
        expect(out.messagesMap).toBe(map);
    });

    it('trims to the most recent N and flags trimmed when over the cap', () => {
        const total = MAX_MESSAGES_PER_SESSION + 25;
        const { messages, map } = newestFirst(total);
        const out = capSessionMessages(messages, map, createReducer());

        expect(out.trimmed).toBe(true);
        expect(out.messages).toHaveLength(MAX_MESSAGES_PER_SESSION);
        expect(Object.keys(out.messagesMap)).toHaveLength(MAX_MESSAGES_PER_SESSION);

        expect(out.messages[0].id).toBe(`m${total}`);
        expect(out.messages[MAX_MESSAGES_PER_SESSION - 1].id).toBe(`m${total - MAX_MESSAGES_PER_SESSION + 1}`);

        for (const m of out.messages) {
            expect(out.messagesMap[m.id]).toBe(m);
        }
        expect(out.messagesMap['m1']).toBeUndefined();
        expect(out.messages.find(m => m.id === 'm1')).toBeUndefined();
    });

    it('releases reducer payloads alongside the visible message cap', () => {
        const total = MAX_MESSAGES_PER_SESSION + 25;
        const { messages, map } = newestFirst(total);
        const reducerState = createReducer();

        for (let index = 1; index <= total; index++) {
            reducerState.messages.set(`m${index}`, {
                id: `m${index}`,
                realID: null,
                createdAt: index,
                role: 'agent',
                text: null,
                event: null,
                tool: {
                    name: 'Bash',
                    state: 'completed',
                    input: { command: `command-${index}` },
                    result: `${index}:`.padEnd(128 * 1024, String(index % 10)),
                    createdAt: index,
                    startedAt: index,
                    completedAt: index,
                    description: null,
                },
            });
        }

        const capped = capSessionMessages(messages, map, reducerState);

        expect(capped.messages).toHaveLength(MAX_MESSAGES_PER_SESSION);
        expect(reducerState.messages.size).toBe(MAX_MESSAGES_PER_SESSION);
        expect(reducerState.messages.get('m1')).toBeUndefined();
    });

    it('bounds one large sidechain while preserving its newest messages and order', () => {
        const reducerState = createReducer();
        const childCount = MAX_SIDECHAIN_MESSAGES_PER_SESSION + 25;
        const children = Array.from({ length: childCount }, (_, index) => ({
            id: `child-${index + 1}`,
            kind: 'agent-text',
            localId: null,
            createdAt: index + 1,
            text: `child ${index + 1}`,
        }) as Message);
        const task = {
            id: 'task',
            kind: 'tool-call',
            localId: null,
            createdAt: 1,
            tool: {
                name: 'Task',
                state: 'completed',
                input: {},
                createdAt: 1,
                startedAt: 1,
                completedAt: 1,
                description: null,
            },
            children,
        } as Message;

        reducerState.messages.set('task', {
            id: 'task', realID: 'task-source', createdAt: 1, role: 'agent',
            text: null, event: null, tool: task.kind === 'tool-call' ? task.tool : null,
        });
        for (const child of children) {
            reducerState.messages.set(child.id, {
                id: child.id, realID: `${child.id}-source`, createdAt: child.createdAt,
                role: 'agent', text: child.kind === 'agent-text' ? child.text : null,
                event: null, tool: null,
            });
        }
        reducerState.sidechains.set('task-source', children.map((child) => reducerState.messages.get(child.id)!));

        const capped = capSessionMessages([task], { task }, reducerState);
        const cappedTask = capped.messages[0];

        expect(capped.trimmed).toBe(true);
        expect(cappedTask.kind).toBe('tool-call');
        if (cappedTask.kind !== 'tool-call') throw new Error('expected tool call');
        expect(cappedTask.children).toHaveLength(MAX_SIDECHAIN_MESSAGES_PER_SESSION);
        expect(cappedTask.children[0].id).toBe('child-26');
        expect(cappedTask.children.at(-1)?.id).toBe(`child-${childCount}`);
        expect(reducerState.messages.size).toBe(MAX_SIDECHAIN_MESSAGES_PER_SESSION + 1);
        expect(reducerState.messages.has('child-1')).toBe(false);
    });

    it('retains a running tool outside the visible budget until its result arrives', () => {
        const reducerState = createReducer();
        const { messages, map } = newestFirst(MAX_MESSAGES_PER_SESSION + 1);
        reducerState.messages.set('m1', {
            id: 'm1', realID: 'source-1', createdAt: 1, role: 'agent',
            text: null, event: null,
            tool: {
                name: 'Bash', state: 'running', input: {}, result: undefined,
                createdAt: 1, startedAt: 1, completedAt: null, description: null,
            },
        });
        reducerState.toolIdToMessageId.set('tool-1', 'm1');

        capSessionMessages(messages, map, reducerState);

        expect(reducerState.messages.has('m1')).toBe(true);
        expect(reducerState.toolIdToMessageId.get('tool-1')).toBe('m1');
    });

    it('stays bounded through repeated large tool-result cap cycles', () => {
        const reducerState = createReducer();
        let visibleMessages: Message[] = [];
        let visibleMap: Record<string, Message> = {};
        const total = MAX_MESSAGES_PER_SESSION * 3;
        const payloadSize = 32 * 1024;

        for (let index = 1; index <= total; index++) {
            const id = `stress-${index}`;
            const result = `${index}:`.padEnd(payloadSize, String(index % 10));
            const message = {
                id,
                kind: 'tool-call',
                localId: null,
                createdAt: index,
                tool: {
                    name: 'Bash', state: 'completed', input: { command: id }, result,
                    createdAt: index, startedAt: index, completedAt: index,
                    description: null,
                },
                children: [],
            } as Message;
            reducerState.messages.set(id, {
                id, realID: `source-${index}`, createdAt: index, role: 'agent',
                text: null, event: null, tool: message.kind === 'tool-call' ? message.tool : null,
            });
            visibleMap[id] = message;
            visibleMessages = [message, ...visibleMessages];

            const capped = capSessionMessages(visibleMessages, visibleMap, reducerState);
            visibleMessages = capped.messages;
            visibleMap = capped.messagesMap;
        }

        const retainedPayloadBytes = [...reducerState.messages.values()]
            .reduce((totalBytes, message) => totalBytes + String(message.tool?.result ?? '').length, 0);
        expect(visibleMessages).toHaveLength(MAX_MESSAGES_PER_SESSION);
        expect(Object.keys(visibleMap)).toHaveLength(MAX_MESSAGES_PER_SESSION);
        expect(reducerState.messages.size).toBe(MAX_MESSAGES_PER_SESSION);
        expect(reducerState.messages.has('stress-1')).toBe(false);
        expect(reducerState.messages.has(`stress-${total}`)).toBe(true);
        expect(retainedPayloadBytes).toBe(MAX_MESSAGES_PER_SESSION * payloadSize);
    });
});

describe('compactInactiveSessionMessages', () => {
    it('reclaims paged scrollback only after it exceeds the live cap', () => {
        const { messages, map } = newestFirst(MAX_MESSAGES_PER_SESSION + 100);
        const compacted = compactInactiveSessionMessages({
            messages,
            messagesMap: map,
            reducerState: createReducer(),
        });

        expect(compacted?.messages).toHaveLength(MAX_MESSAGES_PER_SESSION);
        expect(Object.keys(compacted?.messagesMap ?? {})).toHaveLength(MAX_MESSAGES_PER_SESSION);
        expect(compacted?.hasMoreOlder).toBe(true);
    });

    it('is a no-op when the inactive transcript is already bounded', () => {
        const { messages, map } = newestFirst(MAX_MESSAGES_PER_SESSION);
        expect(compactInactiveSessionMessages({
            messages,
            messagesMap: map,
            reducerState: createReducer(),
        })).toBeNull();
    });
});

describe('evictSessionMessages', () => {
    it('removes the target session without mutating the input', () => {
        const input = { a: 1, b: 2, c: 3 };
        const out = evictSessionMessages(input, 'b');
        expect(out).toEqual({ a: 1, c: 3 });
        expect('b' in out).toBe(false);
        expect(input).toEqual({ a: 1, b: 2, c: 3 });
    });

    it('returns the same reference when the session is absent (no needless copy)', () => {
        const input = { a: 1 };
        const out = evictSessionMessages(input, 'missing');
        expect(out).toBe(input);
    });
});
