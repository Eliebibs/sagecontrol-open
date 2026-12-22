import { describe, expect, it } from 'vitest';
import type { AgentCard } from './agentsStore';
import type { Message } from '@/sync/typesMessage';
import { cardStatus, groupByRepo, previewLines, previewSessionId, recentTranscriptText } from './guild';

function card(over: Partial<AgentCard> & { id: string }): AgentCard {
    return {
        name: over.id,
        charter: '',
        digest: '',
        machineId: 'm1',
        projectPath: '/Users/dev/repos/' + over.id,
        provider: 'claude',
        lineage: [],
        filesTouched: [],
        lastActiveAt: '2026-09-01T00:00:00.000Z',
        state: 'dormant',
        tags: [],
        ...over,
    } as AgentCard;
}

describe('groupByRepo', () => {
    it('shelves by label, newest shelf first, live cards first inside a shelf', () => {
        const cards = [
            card({ id: 'a', projectPath: '/r/acme', lastActiveAt: '2026-09-01T00:00:00Z' }),
            card({ id: 'b', projectPath: '/r/sage', lastActiveAt: '2026-09-05T00:00:00Z' }),
            card({ id: 'c', projectPath: '/r/acme', lastActiveAt: '2026-09-06T00:00:00Z' }),
            card({ id: 'd', projectPath: '/r/acme', lastActiveAt: '2026-08-01T00:00:00Z' }),
        ];
        const shelves = groupByRepo(cards, (c) => c.projectPath.split('/').pop()!, (c) => c.id === 'd');
        expect(shelves.map((s) => s.label)).toEqual(['acme', 'sage']);
        expect(shelves[0].cards.map((c) => c.id)).toEqual(['d', 'c', 'a']);
        expect(shelves[0].live).toBe(1);
        expect(shelves[1].live).toBe(0);
    });

    it('ties on recency break by label so the order never jitters', () => {
        const cards = [card({ id: 'z', projectPath: '/r/zeta' }), card({ id: 'a', projectPath: '/r/alpha' })];
        const shelves = groupByRepo(cards, (c) => c.projectPath.split('/').pop()!, () => false);
        expect(shelves.map((s) => s.label)).toEqual(['alpha', 'zeta']);
    });
});

describe('previewSessionId', () => {
    it('prefers the open episode, else the latest one, else null', () => {
        const open = card({ id: 'o', lineage: [
            { sessionId: 's1', provider: 'claude', startedAt: '2026-09-01T00:00:00Z', endedAt: '2026-09-02T00:00:00Z', birth: 'new' },
            { sessionId: 's2', provider: 'claude', startedAt: '2026-09-03T00:00:00Z', endedAt: null, birth: 'resume' },
        ] as AgentCard['lineage'] });
        expect(previewSessionId(open)).toBe('s2');
        const closed = card({ id: 'c', lineage: [
            { sessionId: 's1', provider: 'claude', startedAt: '2026-09-01T00:00:00Z', endedAt: '2026-09-02T00:00:00Z', birth: 'new' },
        ] as AgentCard['lineage'] });
        expect(previewSessionId(closed)).toBe('s1');
        expect(previewSessionId(card({ id: 'n' }))).toBeNull();
    });
});

describe('previewLines', () => {
    const msg = (m: Partial<Message> & { kind: Message['kind']; createdAt: number }): Message =>
        ({ id: String(m.createdAt), localId: null, ...m }) as Message;

    it('returns the newest lines last regardless of input order, collapsing tool runs', () => {
        const messages: Message[] = [
            msg({ kind: 'agent-text', createdAt: 5, text: 'Done — **shipped** the fix.' } as any),
            msg({ kind: 'tool-call', createdAt: 4, tool: {} as any, children: [] } as any),
            msg({ kind: 'tool-call', createdAt: 3, tool: {} as any, children: [] } as any),
            msg({ kind: 'tool-call', createdAt: 2, tool: {} as any, children: [] } as any),
            msg({ kind: 'user-text', createdAt: 1, text: 'fix the build\n\n[Current date/time: x]', displayText: 'fix the build' } as any),
        ];
        expect(previewLines(messages, 3)).toEqual([
            { role: 'you', text: 'fix the build' },
            { role: 'agent', text: 'ran 3 tools' },
            { role: 'agent', text: 'Done — shipped the fix.' },
        ]);
    });

    it('drops thinking, events and empty text, and honours the count', () => {
        const messages: Message[] = [
            msg({ kind: 'user-text', createdAt: 1, text: 'one' } as any),
            msg({ kind: 'agent-text', createdAt: 2, text: 'pondering', isThinking: true } as any),
            msg({ kind: 'agent-event', createdAt: 3, event: {} as any } as any),
            msg({ kind: 'agent-text', createdAt: 4, text: '```js\nx\n```' } as any),
            msg({ kind: 'user-text', createdAt: 5, text: 'two' } as any),
        ];
        expect(previewLines(messages, 2)).toEqual([
            { role: 'agent', text: '[code]' },
            { role: 'you', text: 'two' },
        ]);
    });
});

describe('recentTranscriptText', () => {
    const msg = (m: Partial<Message> & { kind: Message['kind']; createdAt: number }): Message =>
        ({ id: String(m.createdAt), localId: null, ...m }) as Message;
    it('joins user and agent text chronologically and keeps the newest when capped', () => {
        const messages: Message[] = [
            msg({ kind: 'agent-text', createdAt: 2, text: 'second **bold**' } as any),
            msg({ kind: 'tool-call', createdAt: 3, tool: {} as any, children: [] } as any),
            msg({ kind: 'user-text', createdAt: 1, text: 'first' } as any),
            msg({ kind: 'agent-text', createdAt: 4, text: 'third', isThinking: true } as any),
        ];
        expect(recentTranscriptText(messages)).toBe('first\nsecond bold');
        expect(recentTranscriptText(messages, 6)).toBe('d bold');
    });
});

describe('cardStatus', () => {
    it('ranks needs-you over unread over working over idle over lifecycle', () => {
        expect(cardStatus({ running: true, thinking: true, attention: 'blocked', state: 'active' }).label).toBe('needs you');
        expect(cardStatus({ running: true, thinking: true, attention: 'unread', state: 'active' }).kind).toBe('unread');
        expect(cardStatus({ running: true, thinking: true, attention: 'none', state: 'active' })).toEqual({ kind: 'working', label: 'working…', hot: true });
        expect(cardStatus({ running: true, thinking: false, attention: 'none', state: 'active' }).label).toBe('live · idle');
        expect(cardStatus({ running: false, thinking: false, attention: 'none', state: 'dormant' }).label).toBe('dormant');
        expect(cardStatus({ running: false, thinking: false, attention: 'none', state: 'archived' }).label).toBe('archived');
    });
});
