import { describe, expect, it, vi } from 'vitest';

import {
  terminateEnvironmentProcesses,
  type EnvironmentProcessCandidate,
  type ProcessInspection,
} from './process-cleanup';

const candidate = (pid: number): EnvironmentProcessCandidate => ({ pid, label: `session ${pid}`, kind: 'session' });

describe('terminateEnvironmentProcesses', () => {
  it('signals only verified environment processes and leaves production untouched', async () => {
    const inspections = new Map<number, ProcessInspection>([
      [101, { status: 'owned', process: { pid: 101 } }],
      [202, { status: 'foreign' }],
    ]);
    const signal = vi.fn((pid: number) => {
      if (Math.abs(pid) === 101) inspections.set(101, { status: 'dead' });
    });

    const result = await terminateEnvironmentProcesses([candidate(101), candidate(202)], '/tmp/dev-home', {
      inspect: (entry) => inspections.get(entry.pid) ?? { status: 'dead' },
      signal,
      wait: async () => {},
    });

    expect(signal).toHaveBeenCalledTimes(1);
    expect(signal).toHaveBeenCalledWith(101, 'SIGTERM');
    expect(result).toMatchObject({ terminated: 1, skippedForeign: 1, survivors: [] });
  });

  it('revalidates ownership before escalating to SIGKILL', async () => {
    let inspectionCount = 0;
    const signal = vi.fn();
    const result = await terminateEnvironmentProcesses([candidate(101)], '/tmp/dev-home', {
      inspect: () => ++inspectionCount === 1
        ? { status: 'owned', process: { pid: 101 } }
        : { status: 'foreign' },
      signal,
      wait: async () => {},
    });

    expect(signal).toHaveBeenCalledTimes(1);
    expect(signal).toHaveBeenCalledWith(101, 'SIGTERM');
    expect(result.terminated).toBe(1);
  });

  it('fails closed when a process cannot be verified', async () => {
    const signal = vi.fn();
    const result = await terminateEnvironmentProcesses([candidate(101)], '/tmp/dev-home', {
      inspect: () => ({ status: 'unverifiable' }),
      signal,
      wait: async () => {},
    });

    expect(signal).not.toHaveBeenCalled();
    expect(result.unverifiable).toEqual([candidate(101)]);
  });
});
