import { open, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'

const DAY_MS = 24 * 60 * 60 * 1000
const DEFAULT_MAX_AGE_MS = 14 * DAY_MS
const DEFAULT_MAX_TOTAL_BYTES = 256 * 1024 * 1024
const DEFAULT_MINIMUM_INACTIVE_AGE_MS = 10 * 60 * 1000
const RETENTION_INTERVAL_MS = 6 * 60 * 60 * 1000
const STALE_LOCK_AGE_MS = 10 * 60 * 1000

type LogCandidate = {
  path: string
  modifiedMs: number
  size: number
  isProtected: boolean
}

export type LogRetentionOptions = {
  currentLogPath?: string
  maxAgeMs?: number
  maxTotalBytes?: number
  minimumInactiveAgeMs?: number
  nowMs?: number
  isPidActive?: (pid: number) => boolean
}

export type LogRetentionResult = {
  deletedFiles: number
  deletedBytes: number
  remainingBytes: number
}

function defaultIsPidActive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

function logOwnerPid(filename: string): number | null {
  const match = filename.match(/-pid-(\d+)(?:-daemon)?\.log$/)
  if (!match) return null
  const pid = Number(match[1])
  return Number.isSafeInteger(pid) && pid > 0 ? pid : null
}

export async function enforceLogRetention(
  logsDir: string,
  options: LogRetentionOptions = {},
): Promise<LogRetentionResult> {
  const nowMs = options.nowMs ?? Date.now()
  const maxAgeMs = options.maxAgeMs ?? DEFAULT_MAX_AGE_MS
  const maxTotalBytes = options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES
  const minimumInactiveAgeMs = options.minimumInactiveAgeMs ?? DEFAULT_MINIMUM_INACTIVE_AGE_MS
  const currentLogPath = options.currentLogPath ? resolve(options.currentLogPath) : null
  const isPidActive = options.isPidActive ?? defaultIsPidActive

  let filenames: string[]
  try {
    filenames = (await readdir(logsDir)).filter(filename => filename.endsWith('.log'))
  } catch {
    return { deletedFiles: 0, deletedBytes: 0, remainingBytes: 0 }
  }

  const candidates = (await Promise.all(filenames.map(async filename => {
    const path = join(logsDir, filename)
    try {
      const fileStat = await stat(path)
      const ownerPid = logOwnerPid(filename)
      return {
        path,
        modifiedMs: fileStat.mtimeMs,
        size: fileStat.size,
        isProtected: resolve(path) === currentLogPath || (ownerPid !== null && isPidActive(ownerPid)),
      } satisfies LogCandidate
    } catch {
      return null
    }
  }))).filter((candidate): candidate is LogCandidate => candidate !== null)

  candidates.sort((a, b) => a.modifiedMs - b.modifiedMs)
  let remainingBytes = candidates.reduce((total, candidate) => total + candidate.size, 0)
  let deletedBytes = 0
  let deletedFiles = 0

  for (const candidate of candidates) {
    const inactiveAgeMs = nowMs - candidate.modifiedMs
    const isOld = inactiveAgeMs > maxAgeMs
    const isOverBudget = remainingBytes > maxTotalBytes
    const canDelete = !candidate.isProtected && inactiveAgeMs > minimumInactiveAgeMs
    if (!canDelete || (!isOld && !isOverBudget)) continue

    try {
      await unlink(candidate.path)
      remainingBytes -= candidate.size
      deletedBytes += candidate.size
      deletedFiles += 1
    } catch {
    }
  }

  return { deletedFiles, deletedBytes, remainingBytes }
}

export async function runLogRetentionIfDue(
  logsDir: string,
  options: Pick<LogRetentionOptions, 'currentLogPath'> = {},
): Promise<void> {
  const markerPath = join(logsDir, '.log-retention-check')
  const lockPath = join(logsDir, '.log-retention.lock')
  const nowMs = Date.now()

  try {
    const markerStat = await stat(markerPath)
    if (nowMs - markerStat.mtimeMs < RETENTION_INTERVAL_MS) return
  } catch {
  }

  let lockHandle
  try {
    lockHandle = await open(lockPath, 'wx')
  } catch {
    try {
      const lockStat = await stat(lockPath)
      if (nowMs - lockStat.mtimeMs <= STALE_LOCK_AGE_MS) return
      await unlink(lockPath)
      lockHandle = await open(lockPath, 'wx')
    } catch {
      return
    }
  }

  try {
    await writeFile(markerPath, String(nowMs), 'utf8')
    await enforceLogRetention(logsDir, options)
  } finally {
    await lockHandle.close().catch(() => {})
    await unlink(lockPath).catch(() => {})
  }
}
