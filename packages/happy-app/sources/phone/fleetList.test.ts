import { describe, expect, it } from 'vitest';
import { byRecency, holdOrder, rowState, rowSubtitle, toRow, type FleetRowInput } from './fleetList';
import { clampSwipe, clampSwipeFor, pastAllowThreshold, pastDismissThreshold, swipeFraction, swipeFractionAbs, swipeOutcome, swipeOutcomeFor } from './swipe';
import { entryKey, mergeReceipts, requestDetail } from './needsYou';
import { canSwipeAllow, isExecutionTool, isReadOnlyTool } from './toolClass';

const row = (o: Partial<FleetRowInput>): FleetRowInput => ({
    sessionId: 's', tabId: 't', leafId: 'l', name: 'a', project: 'acme',
    attention: 'none', active: true, thinking: false, updatedAt: 1, ...o,
});

describe('rowState', () => {
    it('ranks blocked > unread > off > working > ready', () => {
        expect(rowState({ attention: 'blocked', active: false, thinking: false })).toBe('needsYou');
        expect(rowState({ attention: 'unread', active: true, thinking: true })).toBe('readyUnread');
        expect(rowState({ attention: 'none', active: false, thinking: true })).toBe('off');
        expect(rowState({ attention: 'none', active: true, thinking: true })).toBe('working');
        expect(rowState({ attention: 'none', active: true, thinking: false })).toBe('ready');
    });
});

describe('byRecency', () => {
    it('puts the newest activity first, whatever the status or project', () => {
        const rows = [
            toRow(row({ sessionId: 'old-needs-you', attention: 'blocked', updatedAt: 1 })),
            toRow(row({ sessionId: 'new-off', active: false, updatedAt: 9, project: 'docs' })),
            toRow(row({ sessionId: 'mid', thinking: true, updatedAt: 5 })),
        ];
        expect(byRecency(rows).map((r) => r.sessionId)).toEqual(['new-off', 'mid', 'old-needs-you']);
    });
    it('never lets two rows with the same stamp trade places', () => {
        const a = toRow(row({ sessionId: 'a', updatedAt: 3 }));
        const b = toRow(row({ sessionId: 'b', updatedAt: 3 }));
        expect(byRecency([b, a]).map((r) => r.sessionId)).toEqual(['a', 'b']);
        expect(byRecency([a, b]).map((r) => r.sessionId)).toEqual(['a', 'b']);
    });
});

describe('holdOrder', () => {
    const at = (id: string, updatedAt: number) => toRow(row({ sessionId: id, updatedAt }));
    it('keeps rows where they were when their activity changes', () => {
        const held = holdOrder(['a', 'b', 'c'], [at('a', 5), at('b', 4), at('c', 99)]);
        expect(held.map((r) => r.sessionId)).toEqual(['a', 'b', 'c']);
    });
    it('puts agents it has not seen on top, newest first, and drops ones that left', () => {
        const held = holdOrder(['a', 'gone', 'b'], [at('b', 1), at('new-old', 2), at('a', 3), at('new-new', 7)]);
        expect(held.map((r) => r.sessionId)).toEqual(['new-new', 'new-old', 'a', 'b']);
    });
    it('is plain recency when nothing has been held yet', () => {
        expect(holdOrder([], [at('x', 1), at('y', 2)]).map((r) => r.sessionId)).toEqual(['y', 'x']);
    });
});

describe('swipe math', () => {
    it('only follows rightwards', () => {
        expect(clampSwipe(-30)).toBe(0);
        expect(clampSwipe(30)).toBe(30);
    });
    it('threshold is 40% of width', () => {
        expect(swipeFraction(200, 400)).toBe(0.5);
        expect(swipeFraction(900, 400)).toBe(1);
        expect(swipeFraction(10, 0)).toBe(0);
        expect(pastAllowThreshold(159, 400)).toBe(false);
        expect(pastAllowThreshold(160, 400)).toBe(true);
    });
    it('release outcome', () => {
        expect(swipeOutcome(120, 400)).toBe('cancel');
        expect(swipeOutcome(200, 400)).toBe('allow');
        expect(swipeOutcome(-500, 400)).toBe('cancel');
    });
});

describe('needs-you helpers', () => {
    it('requestDetail shows the raw input first and the description second', () => {
        expect(requestDetail({ command: ' rm -rf dist ', description: 'Clean build' })).toEqual({ raw: 'rm -rf dist', description: 'Clean build' });
        expect(requestDetail({ file_path: '/x' })).toEqual({ raw: '/x', description: '' });
        expect(requestDetail(null)).toEqual({ raw: '', description: '' });
    });
    it('requestDetail never lets the description stand in for the raw input', () => {
        const d = requestDetail({ description: 'Just a harmless look', args: ['--force'], target: '/etc' });
        expect(d.raw).toContain('--force');
        expect(d.raw).toContain('/etc');
        expect(d.raw).not.toContain('harmless');
        expect(requestDetail({ description: 'only a gloss' }).raw).toBe('');
    });
    it('entryKey', () => {
        expect(entryKey('s', 'r')).toBe('s:r');
        expect(entryKey('s')).toBe('s:unread');
    });
    it('mergeReceipts re-inserts departed entries at their old index and hides live ones', () => {
        const entries = [{ key: 'a', entry: 1 }, { key: 'c', entry: 3 }];
        const out = mergeReceipts(entries, [
            { key: 'b', kind: 'allowed', name: 'B', index: 1 },
            { key: 'a', kind: 'allowed', name: 'A', index: 0 },
        ]);
        expect(out.map((i) => `${i.type}:${i.key}`)).toEqual(['entry:a', 'receipt:b', 'entry:c']);
    });
});

describe('toolClass: swipe-to-allow gate', () => {
    it('allows a swipe only for read-only tools with a short visible request', () => {
        expect(canSwipeAllow('Read', '/Users/dev/repos/a.ts')).toBe(true);
        expect(canSwipeAllow('Grep', 'TODO')).toBe(true);
        expect(canSwipeAllow('WebFetch', 'https://example.com')).toBe(true);
    });
    it('never allows a swipe for execution or mutation tools', () => {
        for (const tool of ['Bash', 'CodexBash', 'GeminiBash', 'shell', 'execute', 'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'ExitPlanMode', 'exit_plan_mode']) {
            expect(isExecutionTool(tool)).toBe(true);
            expect(canSwipeAllow(tool, 'ls')).toBe(false);
        }
    });
    it('denies unknown and MCP tools (allowlist, not blocklist)', () => {
        expect(isReadOnlyTool('mcp__x__delete_everything')).toBe(false);
        expect(canSwipeAllow('mcp__x__delete_everything', 'x')).toBe(false);
        expect(canSwipeAllow(null, 'x')).toBe(false);
    });
    it('denies a swipe when the request is empty or too long to read on the card', () => {
        expect(canSwipeAllow('Read', '')).toBe(false);
        expect(canSwipeAllow('Read', 'a'.repeat(201))).toBe(false);
        expect(canSwipeAllow('Read', 'a\nb\nc\nd')).toBe(false);
    });
});

describe('swipe directions', () => {
    const both = { right: true, left: true };
    it('left past 40% dismisses, right past 40% allows, short releases cancel', () => {
        expect(swipeOutcomeFor(-161, 400, both)).toBe('dismiss');
        expect(swipeOutcomeFor(-159, 400, both)).toBe('cancel');
        expect(swipeOutcomeFor(161, 400, both)).toBe('allow');
        expect(swipeOutcomeFor(159, 400, both)).toBe('cancel');
    });
    it('a disabled direction never commits and does not move the card', () => {
        const leftOnly = { right: false, left: true };
        expect(swipeOutcomeFor(300, 400, leftOnly)).toBe('cancel');
        expect(clampSwipeFor(300, leftOnly)).toBe(0);
        expect(clampSwipeFor(-50, leftOnly)).toBe(-50);
        expect(swipeOutcomeFor(-300, 400, { right: true, left: false })).toBe('cancel');
    });
    it('measures progress in magnitude and guards zero width', () => {
        expect(swipeFractionAbs(-200, 400)).toBe(0.5);
        expect(swipeFractionAbs(-900, 400)).toBe(1);
        expect(swipeFractionAbs(-5, 0)).toBe(0);
        expect(pastDismissThreshold(160, 400)).toBe(false);
    });
});

describe('rowSubtitle', () => {
    it('joins project, status and age, skipping what is missing', () => {
        expect(rowSubtitle('acme', 'Working', '2m')).toBe('acme · Working · 2m');
        expect(rowSubtitle('', 'Ready', '')).toBe('Ready');
    });
});
