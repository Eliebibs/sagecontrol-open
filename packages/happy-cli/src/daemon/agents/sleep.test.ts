import { describe, expect, it } from 'vitest';
import { idleSessions, observe, pidsWithShellDescendants } from './sleep';

const MIN = 60_000;

describe('idleSessions', () => {
  const now = 100 * MIN;
  const candidates = [
    { sessionId: 'quiet', pid: 1 },
    { sessionId: 'thinking', pid: 2 },
    { sessionId: 'recent', pid: 3 },
    { sessionId: 'stale', pid: 4 },
    { sessionId: 'unseen', pid: 5 },
  ];
  const seen = new Map([
    ['quiet', { thinking: false, seenAt: now - 2_000, busyAt: now - 80 * MIN }],
    ['thinking', { thinking: true, seenAt: now - 2_000, busyAt: now - 80 * MIN }],
    ['recent', { thinking: false, seenAt: now - 2_000, busyAt: now - 10 * MIN }],
    ['stale', { thinking: false, seenAt: now - 5 * MIN, busyAt: now - 80 * MIN }],
  ]);

  it('sleeps only a session with fresh evidence that its last turn ended long ago', () => {
    expect(idleSessions(now, 75 * MIN, candidates, seen).map((s) => s.sessionId)).toEqual(['quiet']);
  });
});

describe('pidsWithShellDescendants', () => {
  const ps = [
    '  10     1 /usr/local/bin/node',
    '  11    10 /path/to/claude',
    '  12    11 npm exec @playwright/mcp@latest',
    '  13    11 /bin/zsh',
    '  14    13 sleep',
    '  20     1 node',
    '  21    20 claude',
    '  22    21 node',
  ].join('\n');

  it('flags a tree with a shell anywhere beneath it and clears one with only MCP servers', () => {
    expect([...pidsWithShellDescendants(ps, [10, 20])]).toEqual([10]);
  });
});

describe('observe', () => {
  it('counts idle time across an unbroken run of keepalives', () => {
    let o = observe(undefined, false, 0);
    for (let t = 2_000; t <= 80 * MIN; t += 2_000) o = observe(o, false, t);
    expect(o.busyAt).toBe(0);
    expect(idleSessions(80 * MIN, 75 * MIN, [{ sessionId: 's', pid: 1 }], new Map([['s', o]]))).toHaveLength(1);
  });

  it('starts the clock again when the agent comes back after a gap, however long it idled before', () => {
    const lingering = observe(undefined, false, 0);
    const woken = observe(lingering, false, 5 * 60 * MIN);
    expect(woken.busyAt).toBe(5 * 60 * MIN);
    const now = 5 * 60 * MIN + 30_000;
    expect(idleSessions(now, 75 * MIN, [{ sessionId: 's', pid: 1 }], new Map([['s', observe(woken, false, now - 1_000)]]))).toEqual([]);
  });

  it('a working agent is busy now', () => {
    expect(observe(observe(undefined, false, 0), true, 2_000).busyAt).toBe(2_000);
  });
});
