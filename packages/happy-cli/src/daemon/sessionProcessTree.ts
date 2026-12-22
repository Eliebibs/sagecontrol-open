import { execFileSync } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';

import { logger } from '@/ui/logger';

import { captureProcessStartToken } from './sessionAdoption';

const SESSION_TERM_GRACE_MS = 3000;

type OwnedProcess = { pid: number; startToken: string };

type SessionProcessTreeDependencies = {
  captureStartToken: (pid: number) => string | null;
  expectedStartToken: string | null;
  listGroupMembers: (leaderPid: number) => number[];
  signal: (pid: number, signal: NodeJS.Signals) => void;
};

type KillVerifiedSessionTreeOptions = Partial<SessionProcessTreeDependencies> & {
  pid: number;
  expectedStartToken?: string | null;
};

function listDetachedGroupMembers(leaderPid: number): number[] {
  try {
    const leaderGroup = Number(execFileSync('/bin/ps', ['-p', String(leaderPid), '-o', 'pgid='], {
      encoding: 'utf8',
      timeout: 2000,
    }).trim());
    if (leaderGroup !== leaderPid) return [leaderPid];
    return execFileSync('/bin/ps', ['-axo', 'pid=,pgid='], { encoding: 'utf8', timeout: 5000 })
      .trim()
      .split('\n')
      .map((line) => line.trim().split(/\s+/).map(Number))
      .filter(([pid, processGroup]) => pid > 1 && processGroup === leaderPid)
      .map(([pid]) => pid);
  } catch {
    return [leaderPid];
  }
}

export function killDaemonSessionTree(
  childProcess: ChildProcess,
  graceMs: number = SESSION_TERM_GRACE_MS,
  dependencies: Partial<SessionProcessTreeDependencies> = {},
): boolean {
  const pid = childProcess.pid;
  if (pid === undefined) return false;
  return killVerifiedSessionTree({
    ...dependencies,
    pid,
    expectedStartToken: dependencies.expectedStartToken,
  }, graceMs);
}

export function killVerifiedSessionTree(
  options: KillVerifiedSessionTreeOptions,
  graceMs: number = SESSION_TERM_GRACE_MS,
): boolean {
  const { pid } = options;
  const captureStartToken = options.captureStartToken ?? captureProcessStartToken;
  const expectedStartToken = options.expectedStartToken ?? captureStartToken(pid);
  if (!expectedStartToken || captureStartToken(pid) !== expectedStartToken) return false;

  const signal = options.signal ?? ((targetPid: number, signalName: NodeJS.Signals) => process.kill(targetPid, signalName));
  const listGroupMembers = options.listGroupMembers ?? listDetachedGroupMembers;
  const ownedProcesses: OwnedProcess[] = [];
  for (const memberPid of listGroupMembers(pid)) {
    const startToken = captureStartToken(memberPid);
    if (startToken) ownedProcesses.push({ pid: memberPid, startToken });
  }

  const successfullySignalled: OwnedProcess[] = [];
  let hasUnsignalledLiveProcess = false;
  for (const ownedProcess of ownedProcesses) {
    if (captureStartToken(ownedProcess.pid) !== ownedProcess.startToken) continue;
    try {
      signal(ownedProcess.pid, 'SIGTERM');
      successfullySignalled.push(ownedProcess);
    } catch {
      if (captureStartToken(ownedProcess.pid) === ownedProcess.startToken) {
        hasUnsignalledLiveProcess = true;
      }
    }
  }

  const timer = setTimeout(() => {
    for (const ownedProcess of successfullySignalled) {
      if (captureStartToken(ownedProcess.pid) !== ownedProcess.startToken) continue;
      try { signal(ownedProcess.pid, 'SIGKILL'); } catch {  }
    }
  }, graceMs);
  timer.unref?.();

  if (ownedProcesses.length === 0 || hasUnsignalledLiveProcess) {
    logger.debug(`[DAEMON RUN] Refused to signal session PID ${pid}: no verifiable owned processes`);
    return false;
  }
  return true;
}
