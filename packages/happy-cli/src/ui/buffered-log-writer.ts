import { appendFile, appendFileSync } from 'node:fs'

const DEFAULT_FLUSH_DELAY_MS = 100
const DEFAULT_MAX_BATCH_BYTES = 64 * 1024
const DEFAULT_MAX_PENDING_BYTES = 2 * 1024 * 1024

export type BufferedLogWriterOptions = {
  flushDelayMs?: number
  maxBatchBytes?: number
  maxPendingBytes?: number
  append?: (path: string, data: string) => Promise<void>
  appendSync?: (path: string, data: string) => void
  onError?: (error: unknown) => void
}

export class BufferedLogWriter {
  private readonly append: (path: string, data: string) => Promise<void>
  private readonly appendSync: (path: string, data: string) => void
  private readonly flushDelayMs: number
  private readonly maxBatchBytes: number
  private readonly maxPendingBytes: number
  private readonly onError: (error: unknown) => void

  private pendingChunks: string[] = []
  private pendingBytes = 0
  private activeBatch = ''
  private flushTimer: NodeJS.Timeout | null = null
  private activeFlush: Promise<void> | null = null

  constructor(
    private readonly filePath: string,
    options: BufferedLogWriterOptions = {},
  ) {
    this.append = options.append ?? ((path, data) => new Promise<void>((resolve, reject) => {
      appendFile(path, data, 'utf8', error => error ? reject(error) : resolve())
    }))
    this.appendSync = options.appendSync ?? ((path, data) => appendFileSync(path, data, 'utf8'))
    this.flushDelayMs = options.flushDelayMs ?? DEFAULT_FLUSH_DELAY_MS
    this.maxBatchBytes = options.maxBatchBytes ?? DEFAULT_MAX_BATCH_BYTES
    this.maxPendingBytes = options.maxPendingBytes ?? DEFAULT_MAX_PENDING_BYTES
    this.onError = options.onError ?? (() => {})
  }

  write(chunk: string): void {
    const boundedChunk = this.boundChunk(chunk)
    if (!boundedChunk) return
    this.pendingChunks.push(boundedChunk)
    this.pendingBytes += Buffer.byteLength(boundedChunk)
    this.trimPendingBuffer()

    if (this.pendingBytes >= this.maxBatchBytes && !this.activeFlush) {
      void this.flush()
      return
    }

    this.scheduleFlush()
  }

  async flush(): Promise<void> {
    this.cancelScheduledFlush()
    if (this.activeFlush) {
      await this.activeFlush
      if (this.pendingChunks.length > 0) {
        await this.flush()
      }
      return
    }

    this.activeFlush = this.drainPendingChunks()
    try {
      await this.activeFlush
    } finally {
      this.activeFlush = null
      if (this.pendingChunks.length > 0) {
        this.scheduleFlush()
      }
    }
  }

  flushSyncBeforeExit(): void {
    this.cancelScheduledFlush()
    const remaining = this.activeBatch + this.pendingChunks.join('')
    this.activeBatch = ''
    this.pendingChunks = []
    this.pendingBytes = 0
    if (!remaining) return

    try {
      this.appendSync(this.filePath, remaining)
    } catch (error) {
      this.onError(error)
    }
  }

  private async drainPendingChunks(): Promise<void> {
    while (this.pendingChunks.length > 0) {
      this.activeBatch = this.takeNextBatch()
      try {
        await this.append(this.filePath, this.activeBatch)
      } catch (error) {
        this.onError(error)
      } finally {
        this.activeBatch = ''
      }
    }
  }

  private takeNextBatch(): string {
    const batch: string[] = []
    let batchBytes = 0

    while (this.pendingChunks.length > 0) {
      const next = this.pendingChunks[0]
      const nextBytes = Buffer.byteLength(next)
      if (batch.length > 0 && batchBytes + nextBytes > this.maxBatchBytes) break

      this.pendingChunks.shift()
      this.pendingBytes -= nextBytes
      batch.push(next)
      batchBytes += nextBytes
    }

    return batch.join('')
  }

  private trimPendingBuffer(): void {
    while (this.pendingBytes > this.maxPendingBytes && this.pendingChunks.length > 1) {
      const dropped = this.pendingChunks.shift()
      if (dropped) this.pendingBytes -= Buffer.byteLength(dropped)
    }
  }

  private boundChunk(chunk: string): string {
    const bytes = Buffer.from(chunk)
    if (bytes.length <= this.maxPendingBytes) return chunk
    if (this.maxPendingBytes <= 0) return ''

    let start = bytes.length - this.maxPendingBytes
    while (start < bytes.length && (bytes[start] & 0xc0) === 0x80) start += 1
    return bytes.subarray(start).toString('utf8')
  }

  private scheduleFlush(): void {
    if (this.flushTimer || this.activeFlush) return
    this.flushTimer = setTimeout(() => {
      this.flushTimer = null
      void this.flush()
    }, this.flushDelayMs)
    this.flushTimer.unref?.()
  }

  private cancelScheduledFlush(): void {
    if (!this.flushTimer) return
    clearTimeout(this.flushTimer)
    this.flushTimer = null
  }
}
