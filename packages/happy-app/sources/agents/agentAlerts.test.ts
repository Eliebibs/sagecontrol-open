import { describe, expect, it } from 'vitest';

import { alertsForSession, activeAlerts } from './agentAlerts';
import type { AgentCard } from './agentsStore';

function card(over: Partial<AgentCard> & Pick<AgentCard, 'id'>): AgentCard {
    return {
        name: over.id,
        charter: '',
        digest: '',
        machineId: 'm1',
        projectPath: '/p',
        provider: 'claude',
        lineage: [],
        filesTouched: [],
        lastActiveAt: '2026-09-03T00:00:00Z',
        state: 'active',
        tags: [],
        ...over,
    };
}

const alert = (id: string, sessionId: string, createdAt: string) => ({
    id, sessionId, title: `t-${id}`, body: 'b', severity: 'info' as const, createdAt,
});

describe('alertsForSession', () => {
    it('resolves through lineage ownership, including historical episodes', () => {
        const c = card({
            id: 'c1',
            lineage: [
                { sessionId: 's-old', provider: 'claude', startedAt: '2026-09-01T00:00:00Z', endedAt: '2026-09-02T00:00:00Z', birth: 'new' },
                { sessionId: 's-new', provider: 'claude', startedAt: '2026-09-02T00:00:00Z', endedAt: null, birth: 'rebirth' },
            ],
            alerts: [alert('a1', 's-old', '2026-09-01T01:00:00Z')],
        });
        expect(alertsForSession([c], 's-old').map((a) => a.id)).toEqual(['a1']);
    });

    it("filters out other sessions' alerts on the same card, newest first", () => {
        const c = card({
            id: 'c1',
            lineage: [
                { sessionId: 's1', provider: 'claude', startedAt: '2026-09-01T00:00:00Z', endedAt: '2026-09-02T00:00:00Z', birth: 'new' },
                { sessionId: 's2', provider: 'claude', startedAt: '2026-09-02T00:00:00Z', endedAt: null, birth: 'rebirth' },
            ],
            alerts: [
                alert('a1', 's2', '2026-09-03T01:00:00Z'),
                alert('a2', 's1', '2026-09-03T02:00:00Z'),
                alert('a3', 's2', '2026-09-03T03:00:00Z'),
            ],
        });
        expect(alertsForSession([c], 's2').map((a) => a.id)).toEqual(['a3', 'a1']);
    });

    it('returns empty for an unowned session or alert-less card', () => {
        const c = card({ id: 'c1', lineage: [{ sessionId: 's1', provider: 'claude', startedAt: '2026-09-01T00:00:00Z', endedAt: null, birth: 'new' }] });
        expect(alertsForSession([c], 's1')).toEqual([]);
        expect(alertsForSession([c], 'sX')).toEqual([]);
    });
});

describe('activeAlerts', () => {
    it('drops dismissed ids, keeps order', () => {
        const alerts = [alert('a3', 's', '3'), alert('a2', 's', '2'), alert('a1', 's', '1')];
        expect(activeAlerts(alerts, ['a2']).map((a) => a.id)).toEqual(['a3', 'a1']);
        expect(activeAlerts(alerts, [])).toHaveLength(3);
        expect(activeAlerts(alerts, ['a1', 'a2', 'a3'])).toEqual([]);
    });
});
