import { describe, expect, it } from 'vitest';

import { summarizeSessionMessages } from './sessionMessageSummary';

describe('summarizeSessionMessages', () => {
    it('reports an unloaded transcript when no state exists', () => {
        expect(summarizeSessionMessages(undefined)).toEqual({
            hasMessages: false,
            isLoaded: false,
        });
    });

    it('depends on message presence, not message object identity', () => {
        const before = summarizeSessionMessages({
            messages: [{ id: 'streaming', text: 'hel' }],
            isLoaded: true,
        });
        const after = summarizeSessionMessages({
            messages: [{ id: 'streaming', text: 'hello' }],
            isLoaded: true,
        });

        expect(after).toEqual(before);
    });
});
