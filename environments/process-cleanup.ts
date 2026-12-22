import { execFileSync } from 'node:child_process';
import fs, { realpathSync } from 'node:fs';
import path, { normalize } from 'node:path';

export type EnvironmentProcessCandidate = {
  pid: number;
  label: string;
  kind: 'session' | 'daemon' | 'service' | 'descendant';
  expectedEntrypoint?: string;
  expectedOwnerMarker?: string;
};

type InspectedProcess = {
  pid: number;
};

export type ProcessInspection =
  | { status: 'owned'; process: InspectedProcess }
  | { status: 'dead' | 'foreign' | 'unverifiable' };

type CleanupDependencies = {
  inspect: (candidate: EnvironmentProcessCandidate, expectedHappyHome: string) => ProcessInspection;
  signal: (pid: number, signal: NodeJS.Signals) => void;
  wait: (milliseconds: number) => Promise<void>;
};

export type EnvironmentProcessCleanupResult = {
  terminated: number;
  skippedForeign: number;
  unverifiable: EnvironmentProcessCandidate[];
  survivors: EnvironmentProcessCandidate[];
};

const HAPPY_SESSION_COMMAND = /(?:^|\s)(?:claude|codex|gemini|openclaw|agy)(?:\s|$)/;

function enumerateProcessRows(): Array<{ pid: number; pgid: number; output: string }> {
  try {
    return execFileSync('/bin/ps', ['eww', '-axo', 'pid=,pgid=,command='], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: 10_000,
    })
      .trim()
      .split('\n')
      .map((line) => ({ line, parsed: parseProcessLine(line.trim()) }))
      .filter((row): row is { line: string; parsed: NonNullable<ReturnType<typeof parseProcessLine>> } => Boolean(row.parsed))
      .filter((row) => row.parsed.pid > 1)
      .map((row) => ({ pid: row.parsed.pid, pgid: row.parsed.pgid, output: row.line }));
  } catch (error) {
    throw new Error(`Unable to enumerate processes safely: ${String(error)}`);
  }
}

function ancestorProcessIds(pid: number): Set<number> {
  const ancestors = new Set<number>([pid]);
  let current = pid;
  for (let depth = 0; depth < 64; depth += 1) {
    try {
      const parent = Number(execFileSync('/bin/ps', ['-p', String(current), '-o', 'ppid='], {
        encoding: 'utf8',
        timeout: 2000,
      }).trim());
      if (!Number.isInteger(parent) || parent <= 1 || ancestors.has(parent)) break;
      ancestors.add(parent);
      current = parent;
    } catch {
      break;
    }
  }
  return ancestors;
}

function readPidFile(environmentDir: string, service: string): number | null {
  try {
    const pid = Number.parseInt(fs.readFileSync(path.join(environmentDir, 'pids', `${service}.pid`), 'utf8'), 10);
    return Number.isFinite(pid) ? pid : null;
  } catch {
    return null;
  }
}

export function collectEnvironmentProcessCandidates(
  environmentDir: string,
  repositoryRoot: string,
): EnvironmentProcessCandidate[] {
  const candidates: EnvironmentProcessCandidate[] = [];
  for (const service of ['server', 'web'] as const) {
    const pid = readPidFile(environmentDir, service);
    if (pid !== null) candidates.push({ pid, label: service, kind: 'service' });
  }

  const sessionsPath = path.join(environmentDir, 'cli', 'home', 'sessions.json');
  if (fs.existsSync(sessionsPath)) {
    const sessionsFile = JSON.parse(fs.readFileSync(sessionsPath, 'utf8')) as {
      sessions?: Record<string, { metadata?: { hostPid?: number; happyLibDir?: string } }>;
    };
    for (const [sessionId, session] of Object.entries(sessionsFile.sessions ?? {})) {
      const pid = session.metadata?.hostPid;
      const happyLibDir = session.metadata?.happyLibDir;
      if (!pid) continue;
      candidates.push({
        pid,
        label: `session ${sessionId}`,
        kind: 'session',
        ...(happyLibDir ? { expectedEntrypoint: path.join(happyLibDir, 'dist', 'index.mjs') } : {}),
      });
    }
  }

  const daemonStatePath = path.join(environmentDir, 'cli', 'home', 'daemon.state.json');
  if (fs.existsSync(daemonStatePath)) {
    const daemonState = JSON.parse(fs.readFileSync(daemonStatePath, 'utf8')) as { pid?: number };
    if (daemonState.pid) {
      candidates.push({
        pid: daemonState.pid,
        label: 'daemon',
        kind: 'daemon',
        expectedEntrypoint: path.join(repositoryRoot, 'packages', 'happy-cli', 'dist', 'index.mjs'),
      });
    }
  }

  const expectedHappyHome = path.join(environmentDir, 'cli', 'home');
  const expectedOwnerMarker = canonicalPath(environmentDir);
  const protectedPids = ancestorProcessIds(process.pid);
  const recordedProcessGroups = new Set(candidates.map((candidate) => candidate.pid));
  for (const { pid, pgid, output } of enumerateProcessRows()) {
    if (protectedPids.has(pid)) continue;
    const isRecordedGroup = recordedProcessGroups.has(pgid);
    const inspection = inspectEnvironmentProcessOutput(
      {
        pid,
        label: `environment descendant ${pid}`,
        kind: 'descendant',
        ...(!isRecordedGroup ? { expectedOwnerMarker } : {}),
      },
      expectedHappyHome,
      output,
    );
    if (inspection.status === 'owned' || inspection.status === 'unverifiable') {
      candidates.push({
        pid,
        label: `environment descendant ${pid}`,
        kind: 'descendant',
        ...(!isRecordedGroup ? { expectedOwnerMarker } : {}),
      });
    }
  }

  return candidates;
}

export function clearEnvironmentRuntimeState(environmentDir: string): void {
  for (const runtimePath of [
    path.join(environmentDir, 'pids', 'server.pid'),
    path.join(environmentDir, 'pids', 'web.pid'),
    path.join(environmentDir, 'cli', 'home', 'daemon.state.json'),
    path.join(environmentDir, 'cli', 'home', 'daemon.state.json.lock'),
  ]) {
    try { fs.unlinkSync(runtimePath); } catch {}
  }
}

export async function stopStoredEnvironmentDaemon(
  environmentDir: string,
  repositoryRoot: string,
): Promise<EnvironmentProcessCleanupResult> {
  const statePath = path.join(environmentDir, 'cli', 'home', 'daemon.state.json');
  if (!fs.existsSync(statePath)) {
    return { terminated: 0, skippedForeign: 0, unverifiable: [], survivors: [] };
  }
  const state = JSON.parse(fs.readFileSync(statePath, 'utf8')) as { pid?: number };
  if (!state.pid) {
    return { terminated: 0, skippedForeign: 0, unverifiable: [], survivors: [] };
  }
  const result = await terminateEnvironmentProcesses([{
    pid: state.pid,
    label: 'daemon',
    kind: 'daemon',
    expectedEntrypoint: path.join(repositoryRoot, 'packages', 'happy-cli', 'dist', 'index.mjs'),
  }], path.join(environmentDir, 'cli', 'home'));
  if (result.unverifiable.length === 0 && result.survivors.length === 0) {
    for (const filename of ['daemon.state.json', 'daemon.state.json.lock']) {
      try { fs.unlinkSync(path.join(environmentDir, 'cli', 'home', filename)); } catch {}
    }
  }
  return result;
}

function canonicalPath(value: string): string {
  try {
    return realpathSync.native(value);
  } catch {
    return normalize(value);
  }
}

function parseProcessLine(output: string): { pid: number; pgid: number; commandAndEnvironment: string } | null {
  const match = output.match(/^\s*(\d+)\s+(\d+)\s+(.*)$/s);
  if (!match) return null;
  return {
    pid: Number(match[1]),
    pgid: Number(match[2]),
    commandAndEnvironment: match[3],
  };
}

function commandMatchesCandidate(commandAndEnvironment: string, candidate: EnvironmentProcessCandidate): boolean {
  if (candidate.kind === 'service' || candidate.kind === 'descendant') return true;
  const command = commandAndEnvironment.split(/\s+[A-Z_][A-Z0-9_]*=/, 1)[0];
  if (candidate.expectedEntrypoint) {
    const expected = canonicalPath(candidate.expectedEntrypoint);
    if (!command.includes(expected) && !command.includes(candidate.expectedEntrypoint)) return false;
  } else if (!command.includes('dist/index.mjs') && !command.includes('bin/happy.mjs')) {
    return false;
  }
  return candidate.kind === 'daemon'
    ? /(?:^|\s)daemon(?:\s|$)/.test(command)
    : HAPPY_SESSION_COMMAND.test(command);
}

export function inspectEnvironmentProcess(
  candidate: EnvironmentProcessCandidate,
  expectedHappyHome: string,
): ProcessInspection {
  if (process.platform === 'win32' || /\s/.test(expectedHappyHome)) {
    return { status: 'unverifiable' };
  }

  let output: string;
  try {
    output = execFileSync('/bin/ps', [
      'eww', '-p', String(candidate.pid), '-o', 'pid=,pgid=,command=',
    ], { encoding: 'utf8', timeout: 2000 });
  } catch {
    try {
      process.kill(candidate.pid, 0);
      return { status: 'unverifiable' };
    } catch {
      return { status: 'dead' };
    }
  }

  return inspectEnvironmentProcessOutput(candidate, expectedHappyHome, output);
}

function inspectEnvironmentProcessOutput(
  candidate: EnvironmentProcessCandidate,
  expectedHappyHome: string,
  output: string,
): ProcessInspection {
  const parsed = parseProcessLine(output.trim());
  if (!parsed || parsed.pid !== candidate.pid) return { status: 'unverifiable' };
  const homeMatch = parsed.commandAndEnvironment.match(/(?:^|\s)HAPPY_HOME_DIR=([^\s]+)/);
  if (!homeMatch) return { status: 'foreign' };
  if (canonicalPath(homeMatch[1]) !== canonicalPath(expectedHappyHome)) return { status: 'foreign' };
  if (candidate.expectedOwnerMarker) {
    const ownerMatch = parsed.commandAndEnvironment.match(/(?:^|\s)HAPPY_DEV_ENV_OWNER=([^\s]+)/);
    if (!ownerMatch || canonicalPath(ownerMatch[1]) !== canonicalPath(candidate.expectedOwnerMarker)) {
      return { status: 'foreign' };
    }
  }
  if (!commandMatchesCandidate(parsed.commandAndEnvironment, candidate)) return { status: 'unverifiable' };

  return {
    status: 'owned',
    process: { pid: parsed.pid },
  };
}

function signalOwnedProcess(
  processInfo: InspectedProcess,
  signalName: NodeJS.Signals,
  sendSignal: CleanupDependencies['signal'],
): void {
  try {
    sendSignal(processInfo.pid, signalName);
  } catch {  }
}

export async function terminateEnvironmentProcesses(
  candidates: EnvironmentProcessCandidate[],
  expectedHappyHome: string,
  dependencies: Partial<CleanupDependencies> = {},
): Promise<EnvironmentProcessCleanupResult> {
  const deps: CleanupDependencies = {
    inspect: dependencies.inspect ?? inspectEnvironmentProcess,
    signal: dependencies.signal ?? ((pid, signal) => process.kill(pid, signal)),
    wait: dependencies.wait ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))),
  };
  const uniqueCandidates: EnvironmentProcessCandidate[] = [];
  const seenPids = new Set<number>();
  for (const candidate of candidates) {
    if (seenPids.has(candidate.pid)) continue;
    seenPids.add(candidate.pid);
    uniqueCandidates.push(candidate);
  }
  const result: EnvironmentProcessCleanupResult = {
    terminated: 0,
    skippedForeign: 0,
    unverifiable: [],
    survivors: [],
  };
  const termCandidates: EnvironmentProcessCandidate[] = [];

  for (const candidate of uniqueCandidates) {
    const inspection = deps.inspect(candidate, expectedHappyHome);
    if (inspection.status === 'dead') continue;
    if (inspection.status === 'foreign') {
      result.skippedForeign += 1;
      continue;
    }
    if (inspection.status === 'unverifiable') {
      result.unverifiable.push(candidate);
      continue;
    }
    signalOwnedProcess((inspection as Extract<ProcessInspection, { status: 'owned' }>).process, 'SIGTERM', deps.signal);
    termCandidates.push(candidate);
  }

  if (termCandidates.length > 0) await deps.wait(750);

  const killCandidates: EnvironmentProcessCandidate[] = [];
  for (const candidate of termCandidates) {
    const inspection = deps.inspect(candidate, expectedHappyHome);
    if (inspection.status === 'dead' || inspection.status === 'foreign') {
      result.terminated += 1;
      continue;
    }
    if (inspection.status === 'unverifiable') {
      result.survivors.push(candidate);
      continue;
    }
    signalOwnedProcess((inspection as Extract<ProcessInspection, { status: 'owned' }>).process, 'SIGKILL', deps.signal);
    killCandidates.push(candidate);
  }

  if (killCandidates.length > 0) await deps.wait(250);
  for (const candidate of killCandidates) {
    const inspection = deps.inspect(candidate, expectedHappyHome);
    if (inspection.status === 'dead' || inspection.status === 'foreign') {
      result.terminated += 1;
    } else {
      result.survivors.push(candidate);
    }
  }

  return result;
}
