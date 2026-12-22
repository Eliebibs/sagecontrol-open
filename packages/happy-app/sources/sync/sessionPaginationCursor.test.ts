import { describe, expect, it } from 'vitest';
import { createReducer } from './reducer/reducer';
import { findOldestRetainedSequence } from './sessionPaginationCursor';
import type { Message } from './typesMessage';

describe('findOldestRetainedSequence', () => {
    it('ignores synthetic rows and resolves nested retained server messages', () => {
        const reducerState = createReducer();
        const child = { id: 'child', kind: 'agent-text', createdAt: 20 } as Message;
        const parent = {
            id: 'parent',
            kind: 'tool-call',
            createdAt: 30,
            children: [child],
        } as Message;
        const synthetic = { id: 'permission', kind: 'agent-text', createdAt: 10 } as Message;

        reducerState.messages.set('parent', {
            id: 'parent', realID: 'server-parent', createdAt: 30,
            role: 'agent', text: null, event: null, tool: null,
        });
        reducerState.messages.set('child', {
            id: 'child', realID: 'server-child', createdAt: 20,
            role: 'agent', text: null, event: null, tool: null,
        });
        reducerState.messages.set('permission', {
            id: 'permission', realID: null, createdAt: 10,
            role: 'agent', text: null, event: null, tool: null,
        });

        expect(findOldestRetainedSequence(
            [parent, synthetic],
            reducerState,
            new Map([
                ['server-parent', 30],
                ['server-child', 20],
            ]),
        )).toBe(20);
    });

    it('returns null when no retained row maps to a server sequence', () => {
        expect(findOldestRetainedSequence(
            [{ id: 'local', kind: 'agent-text', createdAt: 1 } as Message],
            createReducer(),
            new Map(),
        )).toBeNull();
    });
});
