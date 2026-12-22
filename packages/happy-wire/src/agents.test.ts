import { describe, expect, it } from 'vitest';
import { AgentCardSchema } from './agents';

const baseCard = {
  id: 'c1', name: 'a', charter: '', digest: '', machineId: 'm', projectPath: '/p',
  provider: 'claude', lineage: [], filesTouched: [], lastActiveAt: '2026-09-02T00:00:00Z',
  state: 'active', tags: [],
};

describe('AgentCard text provenance', () => {
  it('parses cards without provenance fields (pre-engine cards)', () => {
    const parsed = AgentCardSchema.safeParse(baseCard);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.charterSource).toBeUndefined();
  });

  it('round-trips charterSource / digestSource / autoUpdatedAt', () => {
    const parsed = AgentCardSchema.safeParse({
      ...baseCard, charterSource: 'auto', digestSource: 'agent', autoUpdatedAt: '2026-09-02T01:00:00Z',
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.charterSource).toBe('auto');
      expect(parsed.data.digestSource).toBe('agent');
      expect(parsed.data.autoUpdatedAt).toBe('2026-09-02T01:00:00Z');
    }
  });

  it('rejects unknown source values', () => {
    expect(AgentCardSchema.safeParse({ ...baseCard, charterSource: 'human' }).success).toBe(false);
  });
});

describe('AgentCard alerts', () => {
  const alert = {
    id: 'al1', sessionId: 's1', title: 'done', body: 'shipped the thing',
    severity: 'info', createdAt: '2026-09-03T00:00:00Z',
  };

  it('parses cards without alerts (pre-alert cards)', () => {
    const parsed = AgentCardSchema.safeParse(baseCard);
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.alerts).toBeUndefined();
  });

  it('round-trips a valid alert', () => {
    const parsed = AgentCardSchema.safeParse({ ...baseCard, alerts: [alert] });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.alerts).toHaveLength(1);
      expect(parsed.data.alerts![0].severity).toBe('info');
    }
  });

  it('rejects unknown severities', () => {
    expect(AgentCardSchema.safeParse({ ...baseCard, alerts: [{ ...alert, severity: 'urgent' }] }).success).toBe(false);
  });
});
