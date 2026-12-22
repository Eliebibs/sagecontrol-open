import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { getSeedCredentialState } from './environments';

const temporaryDirectories: string[] = [];

function temporaryHome(): string {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'sagecontrol-seed-state-'));
  temporaryDirectories.push(directory);
  return directory;
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

describe('seed credential state', () => {
  it('reuses a complete identity and creates only when no identity exists', () => {
    const emptyHome = temporaryHome();
    expect(getSeedCredentialState(emptyHome)).toBe('new');

    fs.writeFileSync(path.join(emptyHome, 'access.key'), '{}');
    fs.writeFileSync(path.join(emptyHome, 'settings.json'), '{}');
    expect(getSeedCredentialState(emptyHome)).toBe('existing');
  });

  it('fails closed before rotation when either identity file is missing', () => {
    const accessOnly = temporaryHome();
    fs.writeFileSync(path.join(accessOnly, 'access.key'), '{}');
    expect(() => getSeedCredentialState(accessOnly)).toThrow(/incomplete/);

    const settingsOnly = temporaryHome();
    fs.writeFileSync(path.join(settingsOnly, 'settings.json'), '{}');
    expect(() => getSeedCredentialState(settingsOnly)).toThrow(/incomplete/);
  });
});
