import { describe, expect, it } from 'vitest';
import { rowActionFor, deriveState, filterFleet, flatOrder, formatAgo, groupByTab, groupFleet, type FleetAgent } from './fleetModel';

describe('groupByTab', () => {
    it('nests a project group by tab in tab order, keeping row order inside a tab', () => {
        const agents = [
            agent({ sessionId: 'b1', tabId: 'tb', tabLabel: 'acme-ops', tabIndex: 1 }),
            agent({ sessionId: 'a1', tabId: 'ta', tabLabel: 'acme', tabIndex: 0 }),
            agent({ sessionId: 'b2', tabId: 'tb', tabLabel: 'acme-ops', tabIndex: 1 }),
        ];
        expect(groupByTab(agents).map((g) => [g.label, g.agents.map((a) => a.sessionId)])).toEqual([
            ['acme', ['a1']],
            ['acme-ops', ['b1', 'b2']],
        ]);
    });
    it('is a single flat group when every agent shares a tab', () => {
        expect(groupByTab([agent({ sessionId: 'x' }), agent({ sessionId: 'y' })])).toHaveLength(1);
    });
});

function agent(over: Partial<FleetAgent> & { sessionId: string }): FleetAgent {
    return {
        tabId: 't1', leafId: `l-${over.sessionId}`, name: over.sessionId, projectPath: '/Users/dev/repos/acme',
        machineId: 'm1', machineName: 'mini', state: 'ready', lastActivity: 0, ...over,
    };
}

describe('groupFleet', () => {
    it('groups by project path and labels with the basename', () => {
        const groups = groupFleet([
            agent({ sessionId: 'a' }),
            agent({ sessionId: 'b' }),
            agent({ sessionId: 'c', projectPath: '/Users/dev/repos/sage' }),
        ]);
        expect(groups.map((g) => [g.label, g.agents.length])).toEqual([['acme', 2], ['sage', 1]]);
    });

    it('suffixes the machine name only when a basename exists on two machines', () => {
        const groups = groupFleet([
            agent({ sessionId: 'a', machineId: 'm1', machineName: 'mini' }),
            agent({ sessionId: 'b', machineId: 'm2', machineName: 'air' }),
            agent({ sessionId: 'c', projectPath: '/Users/dev/repos/sage' }),
        ]);
        expect(groups.map((g) => g.label).sort()).toEqual(['acme · air', 'acme · mini', 'sage']);
    });

    it('uses the parent folder when a basename collides on one machine', () => {
        const groups = groupFleet([
            agent({ sessionId: 'a', projectPath: '/x/alpha/app' }),
            agent({ sessionId: 'b', projectPath: '/x/beta/app' }),
        ]);
        expect(groups.map((g) => g.label).sort()).toEqual(['alpha/app', 'beta/app']);
    });

    it('sorts sections needsYou, then working, then alphabetical', () => {
        const groups = groupFleet([
            agent({ sessionId: 'a', projectPath: '/r/aaa', state: 'ready' }),
            agent({ sessionId: 'b', projectPath: '/r/zzz', state: 'needsYou' }),
            agent({ sessionId: 'c', projectPath: '/r/mmm', state: 'working' }),
            agent({ sessionId: 'd', projectPath: '/r/bbb', state: 'off' }),
        ]);
        expect(groups.map((g) => g.label)).toEqual(['zzz', 'mmm', 'aaa', 'bbb']);
        expect(groups[0].needsYouCount).toBe(1);
        expect(groups[0].topState).toBe('needsYou');
    });

    it('sorts rows needsYou, working, unread, ready, off then by recency', () => {
        const [g] = groupFleet([
            agent({ sessionId: 'off', state: 'off' }),
            agent({ sessionId: 'ready', state: 'ready' }),
            agent({ sessionId: 'unread', state: 'readyUnread' }),
            agent({ sessionId: 'old', state: 'working', lastActivity: 1 }),
            agent({ sessionId: 'new', state: 'working', lastActivity: 9 }),
            agent({ sessionId: 'needs', state: 'needsYou' }),
        ]);
        expect(g.agents.map((a) => a.sessionId)).toEqual(['needs', 'new', 'old', 'unread', 'ready', 'off']);
    });

    it('groups path-less sessions under the unknown label', () => {
        const [g] = groupFleet([agent({ sessionId: 'a', projectPath: '' })], 'Other');
        expect(g.label).toBe('Other');
    });
});

describe('helpers', () => {
    it('deriveState follows the status-line precedence', () => {
        const base = { exists: true, blocked: false, unread: false, active: true, thinking: false };
        expect(deriveState({ ...base, blocked: true, unread: true })).toBe('needsYou');
        expect(deriveState({ ...base, unread: true })).toBe('readyUnread');
        expect(deriveState({ ...base, active: false })).toBe('off');
        expect(deriveState({ ...base, thinking: true })).toBe('working');
        expect(deriveState(base)).toBe('ready');
        expect(deriveState({ ...base, exists: false })).toBe('off');
    });

    it('formatAgo is compact', () => {
        const now = 1_000_000_000;
        expect(formatAgo(now - 5_000, now)).toBe('now');
        expect(formatAgo(now - 120_000, now)).toBe('2m');
        expect(formatAgo(now - 3 * 3600_000, now)).toBe('3h');
        expect(formatAgo(now - 2 * 86400_000, now)).toBe('2d');
        expect(formatAgo(0, now)).toBe('');
    });

    it('filterFleet matches name or project', () => {
        const list = [agent({ sessionId: 'a', name: 'Fix auth' }), agent({ sessionId: 'b', name: 'Docs', projectPath: '/r/sage' })];
        expect(filterFleet(list, 'auth').map((a) => a.sessionId)).toEqual(['a']);
        expect(filterFleet(list, 'SAGE').map((a) => a.sessionId)).toEqual(['b']);
        expect(filterFleet(list, '  ')).toHaveLength(2);
    });

    it('flatOrder puts needsYou first', () => {
        const out = flatOrder([agent({ sessionId: 'r' }), agent({ sessionId: 'n', state: 'needsYou' })]);
        expect(out[0].sessionId).toBe('n');
    });
});

describe('rowActionFor', () => {
    it('offers inline decisions only for short read-only requests', () => {
        expect(rowActionFor('Read', { file_path: '/a/b.ts' })).toBe('decide');
        expect(rowActionFor('Grep', { pattern: 'x' })).toBe('decide');
    });
    it('sends execution, unknown, empty and long requests to review', () => {
        expect(rowActionFor('Bash', { command: 'ls' })).toBe('review');
        expect(rowActionFor('mcp__x__y', { a: 1 })).toBe('review');
        expect(rowActionFor('Read', {})).toBe('review');
        expect(rowActionFor('Read', undefined)).toBe('review');
        expect(rowActionFor('Read', { p: 'x'.repeat(300) })).toBe('review');
        expect(rowActionFor(null, { a: 1 })).toBe('review');
    });
});
