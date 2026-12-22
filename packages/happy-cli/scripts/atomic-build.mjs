#!/usr/bin/env node

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, copyFileSync, symlinkSync, renameSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const tag = `${process.pid}`;
const stage = join(root, `.build-stage-${tag}`);
const distOld = join(root, `.dist-old-${tag}`);
const dist = join(root, 'dist');

const binOf = (name) => {
  for (const base of [join(root, 'node_modules', '.bin', name), join(root, '..', '..', 'node_modules', '.bin', name)]) {
    if (existsSync(base)) return base;
  }
  return name;
};
const runBin = (name, args = [], cwd = root) => execFileSync(binOf(name), args, { cwd, stdio: 'inherit' });
const cleanup = () => {
  rmSync(stage, { recursive: true, force: true });
  rmSync(distOld, { recursive: true, force: true });
};

try {
  runBin('tsc', ['--noEmit']);

  rmSync(stage, { recursive: true, force: true });
  mkdirSync(stage);
  copyFileSync(join(root, 'package.json'), join(stage, 'package.json'));
  for (const link of ['src', 'node_modules', 'tsconfig.json']) {
    if (existsSync(join(root, link))) symlinkSync(join('..', link), join(stage, link));
  }
  runBin('pkgroll', [], stage);

  const built = join(stage, 'dist');
  if (!existsSync(built)) throw new Error('atomic-build: pkgroll produced no dist in staging');

  if (existsSync(dist)) renameSync(dist, distOld);
  renameSync(built, dist);
} finally {
  cleanup();
}
