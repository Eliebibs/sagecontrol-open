import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

import { Logger } from './logger'

let testDir: string | undefined

afterEach(async () => {
  delete process.env.DEBUG
  if (testDir) await rm(testDir, { force: true, recursive: true })
  testDir = undefined
})

describe('Logger', () => {
  it('does not serialize or write large payloads when debug logging is disabled', async () => {
    testDir = await mkdtemp(join(tmpdir(), 'happy-logger-'))
    const logPath = join(testDir, 'session.log')
    const logger = new Logger(logPath)

    logger.debugLargeJson('large payload', { secretMarker: 'must-not-be-written' })
    await logger.flush()

    const content = await readFile(logPath, 'utf8')
    expect(content).toContain('In production, skipping message inspection')
    expect(content).not.toContain('must-not-be-written')
  })
})
