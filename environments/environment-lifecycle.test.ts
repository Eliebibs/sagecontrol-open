import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { afterEach, describe, expect, it } from 'vitest';

import { getEnvironmentDir, removeEnvironment, stopEnvironment } from './environments';

const repositoryRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const spawnedProcesses: ChildProcess[] = [];
const orphanPids: number[] = [];

function isAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch { return false; }
}

async function waitUntilDead(pid: number): Promise<void> {
  const deadline = Date.now() + 3000;
  while (Date.now() < deadline) {
    if (!isAlive(pid)) return;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
}

function track(child: ChildProcess): ChildProcess {
  spawnedProcesses.push(child);
  return child;
}

afterEach(() => {
  for (const child of spawnedProcesses.splice(0)) {
    if (!child.pid) continue;
    try { process.kill(-child.pid, 'SIGKILL'); } catch {}
    try { process.kill(child.pid, 'SIGKILL'); } catch {}
  }
  for (const pid of orphanPids.splice(0)) {
    try { process.kill(pid, 'SIGKILL'); } catch {}
  }
});

describe('environment lifecycle cleanup', () => {
  it('stops selected owned processes, preserves history, and leaves foreign PIDs alive', async () => {
    const environmentName = `lifecycle-e2e-${process.pid}`;
    const environmentDir = getEnvironmentDir(environmentName);
    const happyHomeDir = path.join(environmentDir, 'cli', 'home');
    const sessionsPath = path.join(happyHomeDir, 'sessions.json');
    const happyLibDir = path.join(repositoryRoot, 'packages', 'happy-cli');
    fs.mkdirSync(happyHomeDir, { recursive: true });

    const owned = track(spawn(process.execPath, [
      '-e', 'setInterval(() => {}, 1000)',
      path.join(happyLibDir, 'dist', 'index.mjs'), 'claude', '--started-by', 'daemon',
    ], { detached: true, stdio: 'ignore', env: { ...process.env, HAPPY_HOME_DIR: happyHomeDir } }));
    const foreign = track(spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'], {
      detached: true,
      stdio: 'ignore',
    }));
    const exitedWrapper = track(spawn(process.execPath, ['-e', `
      const child = require('node:child_process').spawn(
        process.execPath,
        ['-e', 'setInterval(() => {}, 1000)'],
        {
          stdio: 'ignore',
          detached: true,
          env: { ...process.env, HAPPY_DEV_ENV_OWNER: ${JSON.stringify(environmentDir)} },
        },
      );
      child.unref();
      process.stdout.write(String(child.pid) + '\\n');
    `], {
      detached: true,
      stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, HAPPY_HOME_DIR: happyHomeDir },
    }));
    const orphanPid = await new Promise<number>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('wrapper did not report orphan PID')), 2000);
      exitedWrapper.stdout?.once('data', (value) => {
        clearTimeout(timeout);
        resolve(Number(String(value).trim()));
      });
    });
    orphanPids.push(orphanPid);
    if (exitedWrapper.exitCode === null) {
      await new Promise<void>((resolve) => exitedWrapper.once('exit', () => resolve()));
    }

    fs.writeFileSync(sessionsPath, JSON.stringify({ sessions: {
      owned: { metadata: { hostPid: owned.pid, happyLibDir } },
      deadWrapper: { metadata: { hostPid: exitedWrapper.pid, happyLibDir } },
      staleForeignPid: { metadata: { hostPid: foreign.pid, happyLibDir } },
    } }));

    try {
      const result = await stopEnvironment(environmentName);
      await waitUntilDead(owned.pid!);
      expect(result.terminated).toBe(2);
      expect(isAlive(owned.pid!)).toBe(false);
      expect(isAlive(orphanPid)).toBe(false);
      expect(isAlive(foreign.pid!)).toBe(true);
      expect(fs.existsSync(sessionsPath)).toBe(true);

      await removeEnvironment(environmentName);
      expect(fs.existsSync(environmentDir)).toBe(false);
      expect(isAlive(foreign.pid!)).toBe(true);
    } finally {
      fs.rmSync(environmentDir, { recursive: true, force: true });
    }
  }, 15_000);
});
