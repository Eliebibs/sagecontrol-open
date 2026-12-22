import { existsSync, readdirSync, readFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { logger } from '@/ui/logger';
import { type StorageState, mergeStorageState, writeOwnerOnly } from './service-utils';

export function adoptLegacyPerTabLogins(dataDir: string, sharedPath: string): void {
    try {
        let merged: StorageState | null = null;
        for (const entry of readdirSync(dataDir, { withFileTypes: true })) {
            if (!entry.isDirectory()) continue;
            const legacy = join(dataDir, entry.name, 'storage-state.json');
            if (!existsSync(legacy)) continue;
            try {
                const state = JSON.parse(readFileSync(legacy, 'utf8')) as StorageState;
                if (!state.cookies?.length && !state.origins?.length) continue;
                merged = merged ? mergeStorageState(merged, state) : state;
            } catch {  }
        }
        if (!merged) return;
        if (existsSync(sharedPath)) {
            try {
                merged = mergeStorageState(merged, JSON.parse(readFileSync(sharedPath, 'utf8')) as StorageState);
            } catch {  }
        }
        writeOwnerOnly(sharedPath, JSON.stringify(merged));
        logger.debug('[BROWSER] adopted per-tab logins into the shared storage state');
    } catch {  }
}

export function tightenExistingProfilePermissions(dataDir: string): void {
    try {
        for (const entry of readdirSync(dataDir, { withFileTypes: true })) {
            const full = join(dataDir, entry.name);
            try {
                if (entry.isDirectory()) {
                    chmodSync(full, 0o700);
                    const state = join(full, 'storage-state.json');
                    if (existsSync(state)) chmodSync(state, 0o600);
                } else if (entry.isFile()) {
                    chmodSync(full, 0o600);
                }
            } catch {  }
        }
    } catch {  }
}
