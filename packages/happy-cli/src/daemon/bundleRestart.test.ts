import { describe, expect, it } from 'vitest';
import {
  createBundleRestartWatch,
  hasBundleBeenReplaced,
  isSourceCheckout,
} from './bundleRestart';

const projectRoot = '/repo/packages/happy-cli';
const sourceFiles = new Set([
  '/repo/packages/happy-cli/src/daemon/run.ts',
  '/repo/packages/happy-cli/tsconfig.json',
]);

function existsFrom(files: Set<string>) {
  return (path: string) => files.has(path);
}

describe('daemon bundle restart watch', () => {
  it('detects source checkouts', () => {
    expect(isSourceCheckout(projectRoot, existsFrom(sourceFiles))).toBe(true);
    expect(isSourceCheckout(projectRoot, existsFrom(new Set()))).toBe(false);
  });

  it('does not watch bundle mtime in source checkouts by default', () => {
    const watch = createBundleRestartWatch({
      projectRoot,
      env: {},
      exists: existsFrom(sourceFiles),
      stat: () => ({ mtimeMs: 100 }),
    });

    expect(watch.enabled).toBe(false);
    expect(watch.reason).toBe('disabled in source checkout');
    expect(hasBundleBeenReplaced(watch, () => ({ mtimeMs: 200 }))).toBe(false);
  });

  it('watches bundle mtime for packaged installs', () => {
    const watch = createBundleRestartWatch({
      projectRoot,
      env: {},
      exists: existsFrom(new Set()),
      stat: () => ({ mtimeMs: 100 }),
    });

    expect(watch.enabled).toBe(true);
    expect(watch.initialMtimeMs).toBe(100);
    expect(hasBundleBeenReplaced(watch, () => ({ mtimeMs: 100 }))).toBe(false);
    expect(hasBundleBeenReplaced(watch, () => ({ mtimeMs: 200 }))).toBe(true);
  });

  it('allows an explicit env opt-in for source checkouts', () => {
    const watch = createBundleRestartWatch({
      projectRoot,
      env: { HAPPY_DAEMON_RESTART_ON_BUNDLE_CHANGE: '1' },
      exists: existsFrom(sourceFiles),
      stat: () => ({ mtimeMs: 100 }),
    });

    expect(watch.enabled).toBe(true);
    expect(watch.reason).toBe('enabled by HAPPY_DAEMON_RESTART_ON_BUNDLE_CHANGE');
  });

  it('allows an explicit env opt-out for packaged installs', () => {
    const watch = createBundleRestartWatch({
      projectRoot,
      env: { HAPPY_DAEMON_RESTART_ON_BUNDLE_CHANGE: '0' },
      exists: existsFrom(new Set()),
      stat: () => ({ mtimeMs: 100 }),
    });

    expect(watch.enabled).toBe(false);
    expect(watch.reason).toBe('disabled by HAPPY_DAEMON_RESTART_ON_BUNDLE_CHANGE');
  });
});
