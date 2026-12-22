import { describe, expect, it } from 'vitest';
import type { Message } from '@/sync/typesMessage';
import { pendingResponseSince } from './pendingResponse';

const user: Message = { id: 'user', localId: 'local', kind: 'user-text', text: 'hello', createdAt: 2 };
const reply: Message = { id: 'reply', localId: null, kind: 'agent-text', text: 'hi', createdAt: 3 };
describe('unanswered message status', () => {
    it('finds a sent prompt and ignores subsequent presence notifications', () => {
        expect(pendingResponseSince([{ kind: 'agent-event', id: 'ready', createdAt: 3, event: { type: 'ready' } }, user])).toBe(2);
    });
    it('clears once the agent responds and waits again for a follow-up', () => {
        expect(pendingResponseSince([reply, user])).toBeNull();
        expect(pendingResponseSince([{ ...user, createdAt: 4 }, reply, user])).toBe(4);
    });
    it('leaves explicit provider failures to their actionable error cards', () => {
        expect(pendingResponseSince([{ kind: 'agent-event', id: 'failed', createdAt: 3,
            event: { type: 'turn-failed', message: 'Authentication required' } }, user])).toBeNull();
    });
    it('does not invent pending work for an empty transcript', () => {
        expect(pendingResponseSince(undefined)).toBeNull();
        expect(pendingResponseSince([])).toBeNull();
    });
    it('does not nag after a send failure or a command that completes without a reply', () => {
        expect(pendingResponseSince([{ kind: 'agent-event', id: 'send-error', createdAt: 3,
            event: { type: 'message', message: 'Message failed to send' } }, user])).toBeNull();
        expect(pendingResponseSince([{ ...user, text: '/compact' }])).toBeNull();
    });
});
