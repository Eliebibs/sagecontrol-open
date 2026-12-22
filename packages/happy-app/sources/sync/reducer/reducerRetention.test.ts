import { describe, expect, it } from 'vitest';
import type { Message } from '../typesMessage';
import { createReducer } from './reducer';
import { pruneReducerState } from './reducerRetention';

function textMessage(id: string, createdAt: number): Message {
    return {
        id,
        kind: 'agent-text',
        localId: null,
        createdAt,
        text: id,
    };
}

describe('pruneReducerState', () => {
    it('removes every index that points only at an evicted heavy message', () => {
        const state = createReducer();
        state.messages.set('kept', {
            id: 'kept', realID: 'source-kept', createdAt: 2, role: 'agent',
            text: 'kept', event: null, tool: null,
        });
        state.messages.set('dropped', {
            id: 'dropped', realID: 'source-dropped', createdAt: 1, role: 'agent',
            text: null, event: null,
            tool: {
                name: 'Read', state: 'completed', input: { path: '/large' },
                result: 'large result', createdAt: 1, startedAt: 1,
                completedAt: 1, description: null,
            },
        });
        state.toolIdToMessageId.set('tool-dropped', 'dropped');
        state.sidechainToolIdToMessageId.set('side-tool-dropped', 'dropped');
        state.permissions.set('tool-dropped', {
            id: 'tool-dropped', tool: 'Read', arguments: {}, createdAt: 1,
            completedAt: 1, status: 'approved',
        });
        state.localIds.set('local-dropped', 'source-dropped');
        state.messageIds.set('source-dropped', 'dropped');
        state.tracerState.processedIds.add('source-dropped');
        state.tracerState.taskTools.set('source-dropped', {
            messageId: 'source-dropped', prompt: 'old task',
        });
        state.tracerState.promptToTaskId.set('old task', 'source-dropped');
        state.tracerState.uuidToSidechainId.set('old-uuid', 'source-dropped');
        state.tracerState.toolCallToMessageId.set('old-tool-call', 'source-dropped');

        pruneReducerState(state, [textMessage('kept', 2)]);

        expect([...state.messages.keys()]).toEqual(['kept']);
        expect(state.toolIdToMessageId.size).toBe(0);
        expect(state.sidechainToolIdToMessageId.size).toBe(0);
        expect(state.permissions.size).toBe(0);
        expect(state.localIds.size).toBe(0);
        expect(state.messageIds.size).toBe(0);
        expect(state.tracerState.processedIds.size).toBe(0);
        expect(state.tracerState.taskTools.size).toBe(0);
        expect(state.tracerState.promptToTaskId.size).toBe(0);
        expect(state.tracerState.uuidToSidechainId.size).toBe(0);
        expect(state.tracerState.toolCallToMessageId.size).toBe(0);
    });

    it('keeps pending permission state and its tool join indexes', () => {
        const state = createReducer();
        state.messages.set('pending', {
            id: 'pending', realID: 'source-pending', createdAt: 1, role: 'agent',
            text: null, event: null,
            tool: {
                name: 'Bash', state: 'running', input: {}, createdAt: 1,
                startedAt: null, completedAt: null, description: null,
                permission: { id: 'tool-pending', status: 'pending' },
            },
        });
        state.toolIdToMessageId.set('tool-pending', 'pending');
        state.permissions.set('tool-pending', {
            id: 'tool-pending', tool: 'Bash', arguments: {}, createdAt: 1,
            status: 'pending',
        });

        pruneReducerState(state, []);

        expect(state.messages.has('pending')).toBe(true);
        expect(state.toolIdToMessageId.get('tool-pending')).toBe('pending');
        expect(state.permissions.has('tool-pending')).toBe(true);
    });

    it('bounds unresolved tracer orphans to the newest 500 messages', () => {
        const state = createReducer();
        for (let index = 1; index <= 525; index++) {
            state.tracerState.orphanMessages.set(`parent-${index}`, [{
                id: `orphan-${index}`,
                localId: null,
                createdAt: index,
                isSidechain: true,
                role: 'agent',
                content: [],
            }]);
        }

        pruneReducerState(state, []);

        const retained = [...state.tracerState.orphanMessages.values()].flat();
        expect(retained).toHaveLength(500);
        expect(retained.some((message) => message.id === 'orphan-1')).toBe(false);
        expect(retained.some((message) => message.id === 'orphan-525')).toBe(true);
    });

    it('bounds relationship indexes even while their sidechain owner is retained', () => {
        const state = createReducer();
        state.messages.set('owner', {
            id: 'owner', realID: 'source-owner', createdAt: 1, role: 'agent',
            text: null, event: null,
            tool: {
                name: 'Task', state: 'completed', input: {}, createdAt: 1,
                startedAt: 1, completedAt: 1, description: null,
            },
        });
        for (let index = 1; index <= 1_025; index++) {
            state.tracerState.uuidToSidechainId.set(`uuid-${index}`, 'source-owner');
            state.tracerState.toolCallToMessageId.set(`call-${index}`, 'source-owner');
        }
        const owner = {
            id: 'owner', kind: 'tool-call', localId: null, createdAt: 1,
            tool: state.messages.get('owner')!.tool!, children: [],
        } as Message;

        pruneReducerState(state, [owner]);

        expect(state.tracerState.uuidToSidechainId.size).toBe(1_000);
        expect(state.tracerState.toolCallToMessageId.size).toBe(1_000);
        expect(state.tracerState.uuidToSidechainId.has('uuid-1')).toBe(false);
        expect(state.tracerState.uuidToSidechainId.has('uuid-1025')).toBe(true);
    });
});
