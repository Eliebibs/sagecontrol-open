import { mkdtemp, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { enforceLogRetention } from './log-retention'

const DAY_MS = 24 * 60 * 60 * 1000
const NOW_MS = Date.UTC(2026, 7, 6)

let testDir: string | undefined

async function createLog(filename: string, content: string, ageMs: number): Promise<string> {
  if (!testDir) throw new Error('test directory not initialized')
  const path = join(testDir, filename)
  await writeFile(path, content, 'utf8')
  const modified = new Date(NOW_MS - ageMs)
  await utimes(path, modified, modified)
  return path
}

afterEach(async () => {
  if (testDir) await rm(testDir, { force: true, recursive: true })
  testDir = undefined
})

describe('enforceLogRetention', () => {
  it('deletes expired logs while protecting current and live-PID logs', async () => {
    testDir = await mkdtemp(join(tmpdir(), 'happy-log-retention-'))
    const expiredPath = await createLog('expired.log', 'expired', 30 * DAY_MS)
    const currentPath = await createLog('current-pid-999.log', 'current', 30 * DAY_MS)
    const livePath = await createLog('live-pid-42-daemon.log', 'live', 30 * DAY_MS)
    const recentPath = await createLog('recent.log', 'recent', DAY_MS)

    const result = await enforceLogRetention(testDir, {
      currentLogPath: currentPath,
      isPidActive: pid => pid === 42,
      maxAgeMs: 14 * DAY_MS,
      maxTotalBytes: Number.MAX_SAFE_INTEGER,
      nowMs: NOW_MS,
    })

    await expect(stat(expiredPath)).rejects.toThrow()
    await expect(readFile(currentPath, 'utf8')).resolves.toBe('current')
    await expect(readFile(livePath, 'utf8')).resolves.toBe('live')
    await expect(readFile(recentPath, 'utf8')).resolves.toBe('recent')
    expect(result.deletedFiles).toBe(1)
    expect(result.deletedBytes).toBe('expired'.length)
  })

  it('removes oldest inactive logs until the total-size budget is met', async () => {
    testDir = await mkdtemp(join(tmpdir(), 'happy-log-budget-'))
    const oldestPath = await createLog('oldest.log', '12345', 5 * DAY_MS)
    const middlePath = await createLog('middle.log', '67890', 4 * DAY_MS)
    const newestPath = await createLog('newest.log', 'abcde', 3 * DAY_MS)

    const result = await enforceLogRetention(testDir, {
      isPidActive: () => false,
      maxAgeMs: 30 * DAY_MS,
      maxTotalBytes: 10,
      minimumInactiveAgeMs: 0,
      nowMs: NOW_MS,
    })

    await expect(stat(oldestPath)).rejects.toThrow()
    await expect(readFile(middlePath, 'utf8')).resolves.toBe('67890')
    await expect(readFile(newestPath, 'utf8')).resolves.toBe('abcde')
    expect(result).toEqual({ deletedFiles: 1, deletedBytes: 5, remainingBytes: 10 })
  })

  it('never deletes a live log solely to satisfy the size budget', async () => {
    testDir = await mkdtemp(join(tmpdir(), 'happy-log-live-'))
    const livePath = await createLog('session-pid-77.log', 'large-live-log', 30 * DAY_MS)

    const result = await enforceLogRetention(testDir, {
      isPidActive: pid => pid === 77,
      maxAgeMs: DAY_MS,
      maxTotalBytes: 1,
      minimumInactiveAgeMs: 0,
      nowMs: NOW_MS,
    })

    await expect(readFile(livePath, 'utf8')).resolves.toBe('large-live-log')
    expect(result.deletedFiles).toBe(0)
    expect(result.remainingBytes).toBe('large-live-log'.length)
  })
})
