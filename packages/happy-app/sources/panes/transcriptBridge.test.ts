import { describe, expect, it } from 'vitest';

import { buildHandoffPrompt, formatTranscript } from './transcriptBridge';
import type { Message } from '@/sync/typesMessage';

const user = (text: string, id = text): Message => ({
    kind: 'user-text', id, localId: null, createdAt: 0, text,
} as unknown as Message);

const agent = (text: string, opts: { thinking?: boolean } = {}): Message => ({
    kind: 'agent-text', id: text, localId: null, createdAt: 0, text, isThinking: opts.thinking,
} as unknown as Message);

const toolCall = (): Message => ({
    kind: 'tool-call', id: 't', localId: null, createdAt: 0, tool: { name: 'Bash' }, children: [],
} as unknown as Message);

describe('formatTranscript', () => {
    it('renders the conversation oldest-first with speakers', () => {
        const out = formatTranscript([user('hi'), agent('hello'), user('do X')]);

        expect(out.text).toBe('You: hi\n\nAssistant: hello\n\nYou: do X');
        expect(out.included).toBe(3);
        expect(out.dropped).toBe(0);
    });

    it('omits tool calls and thinking blocks', () => {
        const out = formatTranscript([user('hi'), toolCall(), agent('thinking...', { thinking: true }), agent('done')]);

        expect(out.text).toBe('You: hi\n\nAssistant: done');
        expect(out.included).toBe(2);
    });

    it('drops the OLDEST turns when over budget', () => {
        const messages = [user('oldest'), user('middle'), user('newest')];
        const out = formatTranscript(messages, 30);

        expect(out.text).toContain('newest');
        expect(out.text).not.toContain('oldest');
        expect(out.dropped).toBeGreaterThan(0);
    });

    it('always keeps at least one turn even if it exceeds the budget', () => {
        const out = formatTranscript([user('a very long single message')], 5);
        expect(out.included).toBe(1);
    });

    it('reports nothing to carry for an empty or content-free history', () => {
        expect(formatTranscript([]).included).toBe(0);
        expect(formatTranscript([toolCall()]).included).toBe(0);
    });

    it('skips blank messages', () => {
        expect(formatTranscript([user('   '), agent('real')]).included).toBe(1);
    });
});

describe('buildHandoffPrompt', () => {
    it('frames the transcript as history, not as work to do', () => {
        const prompt = buildHandoffPrompt({
            transcript: 'You: hi', dropped: 0, fromAgent: 'Claude', directory: '~/sage',
        });

        expect(prompt).toContain('taking over this conversation from Claude');
        expect(prompt).toContain('~/sage');
        expect(prompt).toContain('Do not re-answer earlier questions');
        expect(prompt).toContain('--- TRANSCRIPT ---');
        expect(prompt).toContain('You: hi');
    });

    it('says so when older messages were trimmed', () => {
        const prompt = buildHandoffPrompt({
            transcript: 'You: hi', dropped: 12, fromAgent: 'Codex', directory: '/tmp',
        });

        expect(prompt).toContain('earliest 12 message(s) are omitted');
    });

    it('stays silent about trimming when nothing was dropped', () => {
        const prompt = buildHandoffPrompt({
            transcript: 'You: hi', dropped: 0, fromAgent: 'Codex', directory: '/tmp',
        });

        expect(prompt).not.toContain('omitted');
    });
});

describe('message ordering', () => {
    const at = (text: string, createdAt: number, kind = 'user-text'): Message => ({
        kind, id: text, localId: null, createdAt, text,
    } as unknown as Message);

    it('orders by timestamp, not array order', () => {
        const newestFirst = [
            at('third', 300),
            at('second', 200, 'agent-text'),
            at('first', 100),
        ];

        const out = formatTranscript(newestFirst);
        expect(out.text).toBe('You: first\n\nAssistant: second\n\nYou: third');
    });

    it('still drops the oldest when newest-first input is over budget', () => {
        const out = formatTranscript([at('newest', 300), at('middle', 200), at('oldest', 100)], 30);
        expect(out.text).toContain('newest');
        expect(out.text).not.toContain('oldest');
    });
});
