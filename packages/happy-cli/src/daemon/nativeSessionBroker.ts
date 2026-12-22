import { createConnection } from 'net';
import { join, resolve } from 'path';
import fs from 'fs/promises';

import type { SpawnSessionOptions, SpawnSessionResult } from '@/modules/common/registerCommonHandlers';

const BROKER_TIMEOUT_MS = 35_000;
const MAX_RESPONSE_BYTES = 64 * 1024;
const DIRECTORY_PROBE_TIMEOUT_MS = 2_000;

interface BrokerState {
  socketPath: string;
  pid: number;
}

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

function isBrokerState(value: unknown, happyHomeDir: string): value is BrokerState {
  if (!value || typeof value !== 'object') return false;
  const state = value as Partial<BrokerState>;
  if (typeof state.socketPath !== 'string' || typeof state.pid !== 'number') return false;
  const home = resolve(join(happyHomeDir, 'native-session-broker')) + '/';
  return resolve(state.socketPath).startsWith(home);
}

export async function tryNativeSessionBroker(
  happyHomeDir: string,
  options: SpawnSessionOptions,
  platform: NodeJS.Platform = process.platform,
): Promise<SpawnSessionResult | null> {
  if (platform !== 'darwin' || !options.machineId || options.agent === 'kimi') {
    return null;
  }
  if (options.environmentVariables && Object.keys(options.environmentVariables).length > 0) {
    return null;
  }
  if (await daemonCanRead(options.directory)) {
    return null;
  }

  let state: BrokerState;
  try {
    const raw = await fs.readFile(join(happyHomeDir, 'native-session-broker', 'state.json'), 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!isBrokerState(parsed, happyHomeDir)) return null;
    if (!isProcessAlive(parsed.pid)) return null;
    state = parsed;
  } catch {
    return null;
  }

  return new Promise((resolveResult) => {
    let requestWasWritten = false;
    let settled = false;
    let response = '';
    const finish = (result: SpawnSessionResult | null) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolveResult(result);
    };
    const socket = createConnection(state.socketPath);
    socket.setEncoding('utf8');
    socket.setTimeout(BROKER_TIMEOUT_MS);
    socket.on('connect', () => {
      requestWasWritten = true;
      socket.write(`${JSON.stringify(options)}\n`);
    });
    socket.on('data', (chunk: string) => {
      response += chunk;
      if (response.length > MAX_RESPONSE_BYTES) {
        finish({ type: 'error', errorMessage: 'Desktop session broker returned too much data' });
        return;
      }
      const newline = response.indexOf('\n');
      if (newline === -1) return;
      try {
        finish(JSON.parse(response.slice(0, newline)) as SpawnSessionResult);
      } catch {
        finish({ type: 'error', errorMessage: 'Desktop session broker returned an invalid response' });
      }
    });
    socket.on('timeout', () => {
      finish({ type: 'error', errorMessage: 'Desktop session broker timed out' });
    });
    socket.on('error', (error: NodeJS.ErrnoException) => {
      const unavailable = error.code === 'ENOENT' || error.code === 'ECONNREFUSED';
      finish(requestWasWritten
        ? { type: 'error', errorMessage: 'Desktop session broker disconnected during launch' }
        : (unavailable ? null : {
          type: 'error',
          errorMessage: `Desktop session broker could not connect (${error.code ?? 'unknown error'})`,
        }));
    });
    socket.on('end', () => {
      if (!settled) {
        finish(requestWasWritten
          ? { type: 'error', errorMessage: 'Desktop session broker closed without a response' }
          : null);
      }
    });
  });
}

async function daemonCanRead(directory: string): Promise<boolean> {
  const probe = fs.readdir(directory).then(() => true, () => false);
  const deadline = new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), DIRECTORY_PROBE_TIMEOUT_MS);
    timer.unref?.();
  });
  return Promise.race([probe, deadline]);
}
