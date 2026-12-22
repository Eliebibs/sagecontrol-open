import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

function extract(relativePath: string, pattern: RegExp, what: string): string {
    const source = readFileSync(resolve(here, relativePath), 'utf8');
    const match = source.match(pattern);
    if (!match) {
        throw new Error(`Could not find ${what} in ${relativePath}`);
    }
    return match[1];
}

describe('codex launch defaults', () => {
    it('DEFAULT_CODEX_MODEL matches the modelMode the app declares for codex', () => {
        const appModelMode = extract(
            '../../../happy-app/sources/sync/agentDefaults.ts',
            /codex:\s*\{[^}]*modelMode:\s*'([^']+)'/,
            'the codex modelMode',
        );
        const cliDefaultModel = extract(
            './runCodex.ts',
            /^const DEFAULT_CODEX_MODEL = '([^']+)';/m,
            'DEFAULT_CODEX_MODEL',
        );
        expect(cliDefaultModel).toBe(appModelMode);
    });
});
