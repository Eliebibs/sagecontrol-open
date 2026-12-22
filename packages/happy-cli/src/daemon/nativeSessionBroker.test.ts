import { createServer, type Server } from 'net';
import fs from 'fs/promises';
import os from 'os';
import { join } from 'path';
import { afterEach, describe, expect, it } from 'vitest';

import { tryNativeSessionBroker } from './nativeSessionBroker';

const temporaryDirectories: string[] = [];
const servers: Server[] = [];

async function createBroker(
  response: object | null,
): Promise<{ happyHomeDir: string; received: Promise<Record<string, unknown>> }> {
  const happyHomeDir = await fs.mkdtemp(join(os.tmpdir(), 'happy-native-broker-'));
  temporaryDirectories.push(happyHomeDir);
  const brokerHome = join(happyHomeDir, 'native-session-broker');
  await fs.mkdir(brokerHome, { mode: 0o700 });
  const socketPath = join(brokerHome, 'broker.sock');
  let resolveReceived!: (request: Record<string, unknown>) => void;
  const received = new Promise<Record<string, unknown>>((resolve) => {
    resolveReceived = resolve;
  });
  const server = createServer((socket) => {
    socket.setEncoding('utf8');
    let request = '';
    socket.on('data', (chunk: string) => {
      request += chunk;
      const newline = request.indexOf('\n');
      if (newline === -1) return;
      resolveReceived(JSON.parse(request.slice(0, newline)) as Record<string, unknown>);
      if (response) socket.end(`${JSON.stringify(response)}\n`);
      else socket.destroy();
    });
  });
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen({ path: socketPath }, resolve);
  });
  await fs.writeFile(
    join(brokerHome, 'state.json'),
    JSON.stringify({ socketPath, pid: process.pid }),
  );
  return { happyHomeDir, received };
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => {
    server.close(() => resolve());
  })));
  await Promise.all(temporaryDirectories.splice(0).map((directory) => (
    fs.rm(directory, { recursive: true, force: true })
  )));
});

describe.sequential('tryNativeSessionBroker', () => {
  it('returns null when no signed desktop broker is running', async () => {
    const happyHomeDir = await fs.mkdtemp(join(os.tmpdir(), 'happy-native-broker-'));
    temporaryDirectories.push(happyHomeDir);

    await expect(tryNativeSessionBroker(happyHomeDir, {
      machineId: 'machine-1',
      directory: '/Users/dev/projects/acme',
    }, 'darwin')).resolves.toBeNull();
  });

  it('forwards the request and returns the signed app response', async () => {
    const { happyHomeDir, received } = await createBroker({
      type: 'success',
      sessionId: 'session-1',
    });
    const request = {
      machineId: 'untrusted-controller-machine',
      directory: '/Users/dev/projects/acme',
      agent: 'claude' as const,
    };

    await expect(tryNativeSessionBroker(happyHomeDir, request, 'darwin')).resolves.toEqual({
      type: 'success',
      sessionId: 'session-1',
    });
    await expect(received).resolves.toMatchObject({
      ...request,
      machineId: 'untrusted-controller-machine',
    });
  });

  it('does not give unauthenticated local control requests protected-folder access', async () => {
    const happyHomeDir = await fs.mkdtemp(join(os.tmpdir(), 'happy-native-broker-'));
    temporaryDirectories.push(happyHomeDir);
    await expect(tryNativeSessionBroker(happyHomeDir, {
      directory: '/Users/dev/projects/acme',
      agent: 'codex',
    }, 'darwin')).resolves.toBeNull();
  });

  it('does not fall back after a connected broker drops the request', async () => {
    const { happyHomeDir } = await createBroker(null);

    await expect(tryNativeSessionBroker(happyHomeDir, {
      machineId: 'machine-1',
      directory: '/Users/dev/projects/acme',
    }, 'darwin')).resolves.toEqual({
      type: 'error',
      errorMessage: 'Desktop session broker closed without a response',
    });
  });
});
