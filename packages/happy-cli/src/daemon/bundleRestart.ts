import { existsSync, statSync } from 'fs';
import type { Stats } from 'fs';
import { join } from 'path';

export type BundleRestartWatch = {
  enabled: boolean;
  bundlePath: string;
  initialMtimeMs: number;
  reason: string;
};

type FileStat = Pick<Stats, 'mtimeMs'>;

type BundleRestartWatchOptions = {
  projectRoot: string;
  env?: NodeJS.ProcessEnv;
  exists?: (path: string) => boolean;
  stat?: (path: string) => FileStat;
};

const ENABLED_VALUES = new Set(['1', 'true', 'yes', 'on']);
const DISABLED_VALUES = new Set(['0', 'false', 'no', 'off']);

function envFlag(value: string | undefined): boolean | undefined {
  if (!value) return undefined;
  const normalized = value.trim().toLowerCase();
  if (ENABLED_VALUES.has(normalized)) return true;
  if (DISABLED_VALUES.has(normalized)) return false;
  return undefined;
}

export function isSourceCheckout(projectRoot: string, exists: (path: string) => boolean = existsSync): boolean {
  return exists(join(projectRoot, 'src', 'daemon', 'run.ts')) && exists(join(projectRoot, 'tsconfig.json'));
}

export function createBundleRestartWatch(options: BundleRestartWatchOptions): BundleRestartWatch {
  const env = options.env ?? process.env;
  const exists = options.exists ?? existsSync;
  const stat = options.stat ?? statSync;
  const bundlePath = join(options.projectRoot, 'dist', 'index.mjs');
  const explicitWatchSetting = envFlag(env.HAPPY_DAEMON_RESTART_ON_BUNDLE_CHANGE);

  if (explicitWatchSetting === false) {
    return {
      enabled: false,
      bundlePath,
      initialMtimeMs: 0,
      reason: 'disabled by HAPPY_DAEMON_RESTART_ON_BUNDLE_CHANGE',
    };
  }

  if (explicitWatchSetting !== true && isSourceCheckout(options.projectRoot, exists)) {
    return {
      enabled: false,
      bundlePath,
      initialMtimeMs: 0,
      reason: 'disabled in source checkout',
    };
  }

  try {
    return {
      enabled: true,
      bundlePath,
      initialMtimeMs: stat(bundlePath).mtimeMs,
      reason: explicitWatchSetting === true ? 'enabled by HAPPY_DAEMON_RESTART_ON_BUNDLE_CHANGE' : 'enabled',
    };
  } catch {
    return {
      enabled: false,
      bundlePath,
      initialMtimeMs: 0,
      reason: 'bundle not found',
    };
  }
}

export function hasBundleBeenReplaced(watch: BundleRestartWatch, stat: (path: string) => FileStat = statSync): boolean {
  if (!watch.enabled || watch.initialMtimeMs <= 0) return false;

  try {
    return stat(watch.bundlePath).mtimeMs !== watch.initialMtimeMs;
  } catch {
    return false;
  }
}
