import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { closeAllDocWatches, docRead, docWatch, watcherCount } from './docStore';
import { clearDocFocus } from './docFocus';
import { makeFileDocId } from '@slopus/happy-wire';

let root: string;

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'sagemd-latency-'));
    process.env.SAGE_DOCS_DIR = mkdtempSync(join(tmpdir(), 'sagemd-latency-push-'));
});

afterEach(() => {
    closeAllDocWatches();
    clearDocFocus();
    rmSync(root, { recursive: true, force: true });
    if (process.env.SAGE_DOCS_DIR) rmSync(process.env.SAGE_DOCS_DIR, { recursive: true, force: true });
    delete process.env.SAGE_DOCS_DIR;
});

describe('write → watch latency', () => {
    it('answers a real file write in well under a second', async () => {
        const path = join(root, 'live.md');
        writeFileSync(path, '# before');
        const id = makeFileDocId('live.md');
        const revision = docRead(root, id).meta!.revision;

        const pending = docWatch(root, id, revision);
        await new Promise((r) => setTimeout(r, 60));

        const started = Date.now();
        writeFileSync(path, '# after');
        const result = await pending;
        const elapsed = Date.now() - started;

        expect(result.meta?.revision).not.toBe(revision);
        expect(elapsed).toBeLessThan(600);
        // eslint-disable-next-line no-console
        console.log(`[sagemd] write → watch answered in ${elapsed}ms`);
    }, 15_000);

    it('coalesces a multi-event editor save into ONE answer', async () => {
        const path = join(root, 'burst.md');
        writeFileSync(path, 'v0');
        const id = makeFileDocId('burst.md');
        const revision = docRead(root, id).meta!.revision;

        const pending = docWatch(root, id, revision);
        await new Promise((r) => setTimeout(r, 60));

        const started = Date.now();
        writeFileSync(path, '');
        writeFileSync(path, 'v1 partial');
        writeFileSync(path, 'v1 final');
        const result = await pending;
        const elapsed = Date.now() - started;

        expect(result.meta?.revision).toBe(docRead(root, id).meta!.revision);
        expect(elapsed).toBeLessThan(600);
    }, 15_000);

    it('costs one held request and nothing else while the document is quiet', async () => {
        const path = join(root, 'quiet.md');
        writeFileSync(path, 'unchanged');
        const id = makeFileDocId('quiet.md');
        const revision = docRead(root, id).meta!.revision;

        const pending = docWatch(root, id, revision);
        await new Promise((r) => setTimeout(r, 400));
        expect(watcherCount()).toBe(1);

        writeFileSync(path, 'changed');
        const result = await pending;
        expect(result.timedOut).toBeFalsy();
        expect(watcherCount()).toBe(0);
    }, 15_000);
});
