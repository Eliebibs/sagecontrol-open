import { describe, expect, it } from 'vitest'

import { summarizeHappyProcessResources } from './doctor'

describe('summarizeHappyProcessResources', () => {
  it('reports bounded point-in-time fleet totals', () => {
    expect(summarizeHappyProcessResources([
      {
        pid: 10,
        command: 'happy daemon start-sync',
        type: 'daemon',
        cpuPercent: 12.5,
        memoryPercent: 1.25,
      },
      {
        pid: 11,
        command: 'happy codex',
        type: 'daemon-spawned-session',
        cpuPercent: 7.5,
        memoryPercent: 0.75,
      },
      {
        pid: 12,
        command: 'happy claude',
        type: 'daemon-spawned-session',
      },
    ])).toEqual({
      processCount: 3,
      cpuPercent: 20,
      memoryPercent: 2,
    })
  })
})
