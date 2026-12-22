import { describe, expect, it, vi } from 'vitest'

import { BufferedLogWriter } from './buffered-log-writer'

describe('BufferedLogWriter', () => {
  it('batches multiple log lines into one asynchronous append', async () => {
    const append = vi.fn(async () => {})
    const writer = new BufferedLogWriter('/tmp/batched.log', {
      append,
      flushDelayMs: 60_000,
    })

    writer.write('first\n')
    writer.write('second\n')
    expect(append).not.toHaveBeenCalled()

    await writer.flush()

    expect(append).toHaveBeenCalledTimes(1)
    expect(append).toHaveBeenCalledWith('/tmp/batched.log', 'first\nsecond\n')
  })

  it('preserves ordering when writes arrive during an active append', async () => {
    let releaseFirstAppend: (() => void) | undefined
    const append = vi.fn((_path: string, _data: string) => new Promise<void>(resolve => {
      releaseFirstAppend ??= resolve
      if (append.mock.calls.length > 1) resolve()
    }))
    const writer = new BufferedLogWriter('/tmp/ordered.log', {
      append,
      maxBatchBytes: 5,
    })

    writer.write('first')
    await vi.waitFor(() => expect(append).toHaveBeenCalledTimes(1))
    writer.write('second')
    releaseFirstAppend?.()
    await writer.flush()

    expect(append.mock.calls.map(call => call[1])).toEqual(['first', 'second'])
  })

  it('uses a synchronous last-chance append for pending output', () => {
    const appendSync = vi.fn()
    const writer = new BufferedLogWriter('/tmp/exiting.log', {
      appendSync,
      flushDelayMs: 60_000,
    })

    writer.write('important final line\n')
    writer.flushSyncBeforeExit()

    expect(appendSync).toHaveBeenCalledWith('/tmp/exiting.log', 'important final line\n')
  })

  it('bounds queued data when the filesystem cannot keep up', () => {
    const appendSync = vi.fn()
    const writer = new BufferedLogWriter('/tmp/bounded.log', {
      appendSync,
      flushDelayMs: 60_000,
      maxPendingBytes: 8,
    })

    writer.write('oldest')
    writer.write('middle')
    writer.write('newest')
    writer.flushSyncBeforeExit()

    expect(appendSync).toHaveBeenCalledWith('/tmp/bounded.log', 'newest')
  })

  it('bounds one oversized UTF-8 log call to the newest complete characters', () => {
    const appendSync = vi.fn()
    const writer = new BufferedLogWriter('/tmp/oversized.log', {
      appendSync,
      flushDelayMs: 60_000,
      maxPendingBytes: 8,
    })

    writer.write('old-prefix🙂tail')
    writer.flushSyncBeforeExit()

    const written = appendSync.mock.calls[0]?.[1] as string
    expect(written).toBe('🙂tail')
    expect(Buffer.byteLength(written)).toBe(8)
  })
})
