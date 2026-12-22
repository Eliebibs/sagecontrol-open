import { beforeEach, describe, expect, it, vi } from 'vitest';

const cards: Record<string, { name?: string; charter?: string; digest?: string }> = {};

vi.mock('@/text', () => ({ t: (key: string) => `tr:${key}` }));
vi.mock('@/sync/storage', () => ({ storage: Object.assign(() => ({}), { getState: () => ({ sessions: {}, unreadSessionIds: new Set() }) }) }));
vi.mock('@/panes/panesStore', () => ({ usePanesStore: () => [] }));
vi.mock('@/panes/commands', () => ({ paneAttention: () => 'none' }));
vi.mock('@/agents/agentsStore', () => ({ agentsStore: Object.assign(() => ({}), { getState: () => ({ cards: {} }) }) }));
vi.mock('@/agents/sessionCard', () => ({
    cardForSession: (id: string) => cards[id] ?? null,
    charterForCard: (card: { charter?: string; digest?: string } | null) => {
        if (!card) return null;
        const first = (s: string) => s.split('\n').map((l) => l.trim()).find(Boolean) ?? '';
        return first(card.charter ?? '') || first(card.digest ?? '') || null;
    },
}));

const { agentRowIdentity, cardNameForSession, outcomeLine, firstSentence, withoutSnoozed, pruneSnoozed } = await import('./fleetAttention');

describe('agentRowIdentity', () => {
    it('prefers the card name over the branch-derived summary', () => {
        expect(agentRowIdentity({
            cardName: 'Docs sweep',
            summary: 'web-specific-onboarding-and-optimizations',
            project: 'sage',
        })).toEqual({ name: 'Docs sweep', project: 'sage' });
    });

    it('falls back to the summary when no card claims the session', () => {
        expect(agentRowIdentity({ summary: 'Fix the login redirect', project: 'acme' }))
            .toEqual({ name: 'Fix the login redirect', project: 'acme' });
    });

    it('treats a blank/whitespace card name as absent', () => {
        expect(agentRowIdentity({ cardName: '   ', summary: 'Fix the login redirect', project: 'acme' }).name)
            .toBe('Fix the login redirect');
    });

    it('falls back to the project when there is neither card name nor summary', () => {
        expect(agentRowIdentity({ project: 'sageControl' }))
            .toEqual({ name: 'sageControl', project: '' });
    });

    it('drops the project tail when the card name IS the project (no "sage · sage")', () => {
        expect(agentRowIdentity({ cardName: 'sage', project: 'sage' }))
            .toEqual({ name: 'sage', project: '' });
    });

    it('still never renders "Untitled" bare — the last resort goes through t()', () => {
        expect(agentRowIdentity({}).name).toBe('tr:sidebar.untitledAgent');
    });
});

describe('cardNameForSession', () => {
    beforeEach(() => { for (const k of Object.keys(cards)) delete cards[k]; });

    it('prefers a self-chosen name over the charter (a title reads better than a sentence)', () => {
        cards['s1'] = { name: 'Design docs wiki', charter: "Own the design docs: tokens, layouts…" };
        expect(cardNameForSession('s1', 'sage')).toBe('Design docs wiki');
    });

    it('falls back to the charter when the name is only the auto-seeded project', () => {
        cards['s1'] = { name: 'sageControl', charter: 'Own the comms layer' };
        expect(cardNameForSession('s1', 'sageControl')).toBe('Own the comms layer');
    });

    it('takes only the charter FIRST line', () => {
        cards['s1'] = { charter: 'Own the comms layer\nAnd a second paragraph of detail' };
        expect(cardNameForSession('s1')).toBe('Own the comms layer');
    });

    it('rejects a card name the daemon auto-seeded from the project path', () => {
        cards['s1'] = { name: 'web-specific-onboarding-and-optimization', charter: '' };
        expect(cardNameForSession('s1', 'web-specific-onboarding-and-optimization')).toBe('');
    });

    it('keeps a real self-chosen name that differs from the project', () => {
        cards['s1'] = { name: 'Docs sweep', charter: '' };
        expect(cardNameForSession('s1', 'sageControl')).toBe('Docs sweep');
    });

    it('falls back to the digest when there is no charter (charterForCard does)', () => {
        cards['s1'] = { name: 'sageControl', charter: '', digest: 'Owns: the mobile home gaps' };
        expect(cardNameForSession('s1', 'sageControl')).toBe('Owns: the mobile home gaps');
    });

    it('returns empty when no card claims the session', () => {
        expect(cardNameForSession('nope', 'sage')).toBe('');
    });
});

const msg = (id: string, createdAt: number, text: string, extra: object = {}) =>
    ({ kind: 'agent-text', id, localId: null, createdAt, text, ...extra }) as any;

describe('outcomeLine', () => {
    it('prefers the card digest first line', () => {
        expect(outcomeLine({ digest: '\n## Shipped the importer\nmore log' }, [msg('a', 1, 'Other.')], 'sum')).toBe('Shipped the importer');
    });
    it('uses the Did clause of an "Owns: … Did: …" digest', () => {
        expect(outcomeLine({ digest: 'Owns: nothing ongoing. Did: ran the loop, all 12 ticks.' }, [], '')).toBe('ran the loop, all 12 ticks.');
    });
    it('finds the Did clause on a later digest line', () => {
        expect(outcomeLine({ digest: 'Own: the Orbit redesign.\nDid: shipped the Loops tab to main.' }, [], '')).toBe('shipped the Loops tab to main.');
    });
    it('treats a scope-only digest as no outcome and reads the newest reply instead', () => {
        const messages = [msg('new', 9, 'Fixed the flaky test. Then ran CI.')];
        expect(outcomeLine({ digest: 'Own: sageControl Orbit redesign (desktop + iPhone) and its feedback loop.' }, messages, 'sum')).toBe('Fixed the flaky test.');
        expect(outcomeLine({ digest: 'OWN: the analytics layer' }, [], 'summary line')).toBe('summary line');
    });
    it('falls back to the newest agent-text first sentence, regardless of array order', () => {
        const messages = [msg('new', 9, 'Fixed the flaky test. Then ran CI.'), msg('old', 1, 'Starting.')];
        expect(outcomeLine({ digest: '' }, messages, 'sum')).toBe('Fixed the flaky test.');
        expect(outcomeLine(null, [...messages].reverse(), 'sum')).toBe('Fixed the flaky test.');
    });
    it('skips empty and thinking messages and fenced code', () => {
        const messages = [msg('t', 9, 'secret', { isThinking: true }), msg('e', 8, '   '), msg('c', 7, '```\ncode\n```\nDeployed to staging!')];
        expect(outcomeLine(null, messages, 'sum')).toBe('Deployed to staging!');
    });
    it('falls back to the summary, then empty', () => {
        expect(outcomeLine(null, [], 'Refactor auth')).toBe('Refactor auth');
        expect(outcomeLine(undefined, undefined, undefined)).toBe('');
    });
    it('clamps to 120 chars', () => {
        expect(firstSentence('x'.repeat(300)).length).toBe(120);
    });
});

describe('inbox snooze', () => {
    const e = (attention: 'blocked' | 'unread', id?: string) => ({ attention, pendingRequest: id ? { requestId: id } : null });
    it('hides only snoozed blocked entries', () => {
        const list = [e('blocked', 'r1'), e('blocked', 'r2'), e('unread')];
        expect(withoutSnoozed(list, ['r1'])).toEqual([list[1], list[2]]);
        expect(withoutSnoozed(list, [])).toBe(list);
    });
    it('prunes resolved requests', () => {
        expect(pruneSnoozed(['r1', 'r2'], new Set(['r2']))).toEqual(['r2']);
    });
});
