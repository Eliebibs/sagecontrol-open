import { describe, expect, it } from 'vitest';
import type { Message } from '@/sync/typesMessage';
import { optionAnswer } from './optionChoice';

const user = (id: string, createdAt: number, text: string): Message => ({ kind: 'user-text', id, localId: null, createdAt, text });
const agent = (id: string, createdAt: number, text: string): Message => ({ kind: 'agent-text', id, localId: null, createdAt, text });
const items = ['Ship it', 'Wait'];

describe('optionAnswer', () => {
    it('is open while nobody has replied', () => {
        expect(optionAnswer([agent('a', 10, 'q'), user('u0', 5, 'Ship it')], 10, items)).toEqual({ picked: null, answered: false });
    });

    it('names the option the first later reply chose, whatever the array order', () => {
        const messages = [user('u2', 30, 'Wait'), agent('b', 25, 'ok'), user('u1', 20, ' Ship it\n')];
        expect(optionAnswer(messages, 10, items)).toEqual({ picked: 'Ship it', answered: true });
    });

    it('sees past the date footer every outgoing message carries', () => {
        const stamped = 'Wait\n\n[Current date/time: Fri, Nov 6, 2026, 12:00 PM EST · 17:00 UTC]';
        expect(optionAnswer([user('u1', 20, stamped)], 10, items)).toEqual({ picked: 'Wait', answered: true });
    });

    it('retires the block without a pick when the reply was typed', () => {
        expect(optionAnswer([user('u1', 20, 'neither, do X')], 10, items)).toEqual({ picked: null, answered: true });
    });
});
