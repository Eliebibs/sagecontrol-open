import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
    resolve: {
        alias: {
            '@slopus/happy-wire': fileURLToPath(new URL('../../../../happy-wire/src/index.ts', import.meta.url)),
            '@': fileURLToPath(new URL('../../', import.meta.url)),
        },
    },
    test: {
        environment: 'node',
        include: ['src/daemon/browser/*.test.ts', 'src/commands/browserImportCookies.test.ts'],
        testTimeout: 60_000,
        hookTimeout: 60_000,
        fileParallelism: false,
    },
});
