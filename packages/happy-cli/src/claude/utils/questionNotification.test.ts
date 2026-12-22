import { describe, expect, it } from 'vitest';
import type { SDKMessage } from '../sdk';
import {
    QUESTION_BODY_MAX,
    getAskUserQuestionBody,
    getAskUserQuestionToolCallIds,
} from './questionNotification';

describe('getAskUserQuestionToolCallIds', () => {
    it('returns AskUserQuestion tool ids from assistant messages', () => {
        const message: SDKMessage = {
            type: 'assistant',
            message: {
                role: 'assistant',
                content: [
                    { type: 'text', text: 'Need clarification.' } as any,
                    { type: 'tool_use', id: 'tool-1', name: 'AskUserQuestion', input: { question: 'Choose one' } },
                    { type: 'tool_use', id: 'tool-2', name: 'Read', input: { file_path: 'README.md' } },
                ]
            }
        } as any;

        expect(getAskUserQuestionToolCallIds(message)).toEqual(['tool-1']);
    });

    it('returns an empty array for non-assistant messages', () => {
        const message: SDKMessage = {
            type: 'user',
            parent_tool_use_id: null,
            message: {
                role: 'user',
                content: 'hello',
            }
        } as SDKMessage;

        expect(getAskUserQuestionToolCallIds(message)).toEqual([]);
    });

    it('returns an empty array when there is no AskUserQuestion tool call', () => {
        const message: SDKMessage = {
            type: 'assistant',
            message: {
                role: 'assistant',
                content: [
                    { type: 'tool_use', id: 'tool-2', name: 'Read', input: { file_path: 'README.md' } },
                ]
            }
        } as any;

        expect(getAskUserQuestionToolCallIds(message)).toEqual([]);
    });
});

function assistantWithQuestion(id: string, questions: unknown): SDKMessage {
    return {
        type: 'assistant',
        message: {
            role: 'assistant',
            content: [
                { type: 'text', text: 'thinking' },
                { type: 'tool_use', id, name: 'AskUserQuestion', input: { questions } },
            ],
        },
    } as any;
}

describe('getAskUserQuestionBody', () => {
    it('says WHAT is being asked, which is the whole point', () => {
        const msg = assistantWithQuestion('t1', [
            { question: 'Send Sam "running 15 late"?', header: 'Send message', options: [], multiSelect: false },
        ]);
        expect(getAskUserQuestionBody(msg, 't1')).toBe('Send message: Send Sam "running 15 late"?');
    });

    it('matches the RIGHT tool call when a turn holds several', () => {
        const msg = {
            type: 'assistant',
            message: {
                role: 'assistant',
                content: [
                    { type: 'tool_use', id: 'a', name: 'AskUserQuestion', input: { questions: [{ header: 'A', question: 'first?' }] } },
                    { type: 'tool_use', id: 'b', name: 'AskUserQuestion', input: { questions: [{ header: 'B', question: 'second?' }] } },
                ],
            },
        } as any;
        expect(getAskUserQuestionBody(msg, 'b')).toBe('B: second?');
    });

    it('carries only the FIRST question, never the options', () => {
        const msg = assistantWithQuestion('t1', [
            {
                question: 'Send it?',
                header: 'Send',
                options: [{ label: 'SECRET-OPTION', description: 'SECRET-DESCRIPTION' }],
                multiSelect: false,
            },
            { question: 'And the second thing?', header: 'Also' },
        ]);
        const body = getAskUserQuestionBody(msg, 't1');
        expect(body).toBe('Send: Send it?');
        expect(body).not.toContain('SECRET-OPTION');
        expect(body).not.toContain('SECRET-DESCRIPTION');
        expect(body).not.toContain('second thing');
    });

    it('caps the length', () => {
        const msg = assistantWithQuestion('t1', [{ question: 'x'.repeat(400), header: 'H' }]);
        const body = getAskUserQuestionBody(msg, 't1')!;
        expect(body.length).toBe(QUESTION_BODY_MAX + 1);
        expect(body.endsWith('\u2026')).toBe(true);
    });

    it('flattens newlines — a push body is one line', () => {
        const msg = assistantWithQuestion('t1', [{ question: 'line one\n\n  line two', header: 'H' }]);
        expect(getAskUserQuestionBody(msg, 't1')).toBe('H: line one line two');
    });

    it('returns null rather than a broken body on odd shapes', () => {
        expect(getAskUserQuestionBody(assistantWithQuestion('t1', []), 't1')).toBeNull();
        expect(getAskUserQuestionBody(assistantWithQuestion('t1', undefined), 't1')).toBeNull();
        expect(getAskUserQuestionBody(assistantWithQuestion('t1', [{}]), 't1')).toBeNull();
        expect(getAskUserQuestionBody(assistantWithQuestion('t1', [{ question: 42 }]), 't1')).toBeNull();
        expect(getAskUserQuestionBody(assistantWithQuestion('t1', []), 'nope')).toBeNull();
    });

    it('works with a question and no header', () => {
        expect(getAskUserQuestionBody(assistantWithQuestion('t1', [{ question: 'Proceed?' }]), 't1'))
            .toBe('Proceed?');
    });

    it('ignores non-assistant messages', () => {
        expect(getAskUserQuestionBody({ type: 'user' } as any, 't1')).toBeNull();
    });
});
