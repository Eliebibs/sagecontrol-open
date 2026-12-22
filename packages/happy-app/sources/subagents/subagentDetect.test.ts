import { describe, expect, it } from 'vitest';
import { detectRunningSubagents, oldestSubagentStartedAt, subagentDurationText } from './subagentDetect';
import type { Message } from '@/sync/typesMessage';

function toolCall(over: {
    id?: string; name?: string; state?: 'running' | 'completed' | 'error';
    input?: any; startedAt?: number | null; createdAt?: number;
}): Message {
    return {
        kind: 'tool-call',
        id: over.id ?? 'm1',
        localId: null,
        createdAt: over.createdAt ?? 1000,
        tool: {
            name: over.name ?? 'Task',
            state: over.state ?? 'running',
            input: over.input ?? { description: 'find bugs', prompt: 'Find bugs in the repo.' },
            createdAt: over.createdAt ?? 1000,
            startedAt: over.startedAt === undefined ? 1500 : over.startedAt,
            completedAt: null,
            description: null,
        },
        children: [],
    } as Message;
}

describe('detectRunningSubagents', () => {
    it('returns nothing when the session is idle (ghost-kill: stale running calls)', () => {
        const found = detectRunningSubagents([toolCall({})], false);
        expect(found).toHaveLength(0);
    });

    it('treats a lagging state with a present result/completedAt as done', () => {
        const m = toolCall({}) as any;
        m.tool.result = { ok: true };
        expect(detectRunningSubagents([m], true)).toHaveLength(0);
    });

    it('finds a running Task call with description/prompt/name', () => {
        const found = detectRunningSubagents([
            toolCall({ input: { description: 'find bugs', prompt: 'Find bugs.', name: 'bug-hunter' } }),
        ]);
        expect(found).toHaveLength(1);
        expect(found[0].name).toBe('bug-hunter');
        expect(found[0].description).toBe('find bugs');
        expect(found[0].prompt).toBe('Find bugs.');
        expect(found[0].startedAt).toBe(1500);
    });

    it('falls back to subagent_type for the name and message createdAt for start', () => {
        const found = detectRunningSubagents([
            toolCall({ input: { prompt: 'p', subagent_type: 'code-reviewer' }, startedAt: null, createdAt: 2000 }),
        ]);
        expect(found[0].name).toBe('code-reviewer');
        expect(found[0].startedAt).toBe(2000);
    });

    it('ignores completed/error calls and non-subagent tools', () => {
        const found = detectRunningSubagents([
            toolCall({ id: 'a', state: 'completed' }),
            toolCall({ id: 'b', state: 'error' }),
            toolCall({ id: 'c', name: 'Bash' }),
            { kind: 'user-text', id: 'u', localId: null, createdAt: 1, text: 'hi' } as Message,
        ]);
        expect(found).toHaveLength(0);
    });

    it('supports the Agent tool name and multiple running subagents', () => {
        const found = detectRunningSubagents([
            toolCall({ id: 'a', name: 'Agent', input: { prompt: 'x', name: 'one' } }),
            toolCall({ id: 'b', name: 'Task', input: { prompt: 'y' } }),
        ]);
        expect(found.map((f) => f.id)).toEqual(['a', 'b']);
        expect(found[1].name).toBeNull();
    });
});

describe('oldestSubagentStartedAt', () => {
    it('returns the earliest start across the running set (the summary row duration)', () => {
        const found = detectRunningSubagents([
            toolCall({ id: 'a', startedAt: 9000 }),
            toolCall({ id: 'b', startedAt: 3000 }),
            toolCall({ id: 'c', startedAt: 5000 }),
        ]);
        expect(oldestSubagentStartedAt(found)).toBe(3000);
    });

    it('returns null for an empty set', () => {
        expect(oldestSubagentStartedAt([])).toBeNull();
    });
});

describe('subagentDurationText', () => {
    it('formats seconds, minutes, hours', () => {
        expect(subagentDurationText(0, 45_000)).toBe('45s');
        expect(subagentDurationText(0, 125_000)).toBe('2m 5s');
        expect(subagentDurationText(0, 3_720_000)).toBe('1h 2m');
        expect(subagentDurationText(10_000, 5_000)).toBe('0s');
    });
});
