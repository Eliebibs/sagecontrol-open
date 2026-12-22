import { describe, expect, it, vi } from 'vitest';

vi.mock('@/utils/toolDisplay', () => ({
    getToolActivityLabel: (tool: { name: string; description: string | null }) => tool.description ?? tool.name,
}));

const { pickSubagents, formatSpan, latestChildTool } = await import('./subagentCards');

const L = { task: 'Task', done: 'Done', failed: 'Failed' };
const NOW = 1_000_000_000;

function call(id: string, over: Partial<{ name: string; state: 'running' | 'completed' | 'error'; input: any; startedAt: number; completedAt: number | null; children: any[]; createdAt: number }> = {}) {
    return {
        kind: 'tool-call' as const, id, localId: null, createdAt: over.createdAt ?? NOW - 60_000, children: over.children ?? [],
        tool: { name: over.name ?? 'Task', state: over.state ?? 'running', input: over.input ?? { description: 'Events UI round 2' }, createdAt: NOW - 60_000, startedAt: over.startedAt ?? NOW - 60_000, completedAt: over.completedAt ?? null, description: null },
    };
}

describe('formatSpan', () => {
    it('reads like a clock, not a stopwatch', () => {
        expect(formatSpan(42_000)).toBe('42s');
        expect(formatSpan(12 * 60_000 + 5_000)).toBe('12m');
        expect(formatSpan(64 * 60_000)).toBe('1h 4m');
        expect(formatSpan(-5)).toBe('0s');
    });
});

describe('pickSubagents', () => {
    it('shows a running task with its latest tool activity and elapsed time', () => {
        const child = call('c', { name: 'Bash', startedAt: NOW - 10_000 });
        (child.tool as any).description = 'Check progress on disk';
        const cards = pickSubagents([call('t', { children: [child] })], NOW, L);
        expect(cards).toEqual([{ id: 't', title: 'Events UI round 2', state: 'working', detail: 'Check progress on disk · 1m', failed: false }]);
    });

    it('ignores other tools and titles a bare task by its agent type', () => {
        const cards = pickSubagents([call('b', { name: 'Bash' }), call('t', { input: { subagent_type: 'Explore' } })], NOW, L);
        expect(cards.map((c) => c.title)).toEqual(['Explore agent']);
    });

    it('keeps a finished task for a while with its duration, then drops it', () => {
        const fresh = call('f', { state: 'completed', startedAt: NOW - 12 * 60_000, completedAt: NOW - 60_000 });
        const stale = call('s', { state: 'completed', startedAt: NOW - 60 * 60_000, completedAt: NOW - 30 * 60_000 });
        const cards = pickSubagents([fresh, stale], NOW, L);
        expect(cards).toEqual([{ id: 'f', title: 'Events UI round 2', state: 'ready', detail: 'Done · 11m', failed: false }]);
    });

    it('puts running first, newest first, and caps the list', () => {
        const msgs = [
            call('old-run', { startedAt: NOW - 300_000, input: { description: 'old' } }),
            call('done', { state: 'completed', completedAt: NOW - 1_000, input: { description: 'done' } }),
            call('new-run', { startedAt: NOW - 5_000, input: { description: 'new' } }),
            call('err', { state: 'error', completedAt: NOW - 500, input: { description: 'err' } }),
        ];
        const cards = pickSubagents(msgs, NOW, L, { limit: 3 });
        expect(cards.map((c) => c.title)).toEqual(['new', 'old', 'err']);
        expect(cards[2]).toMatchObject({ state: 'needsYou', failed: true, detail: 'Failed · 59s' });
    });

    it('finds the newest nested child tool', () => {
        const deep = call('d', { name: 'Read', startedAt: NOW - 1_000 });
        const mid = call('m', { name: 'Bash', startedAt: NOW - 5_000, children: [deep] });
        expect(latestChildTool([call('x', { name: 'Grep', startedAt: NOW - 9_000 }), mid])?.name).toBe('Read');
        expect(latestChildTool([])).toBeNull();
    });
});
