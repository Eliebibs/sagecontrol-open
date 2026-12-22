import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
    FOCUS_ONLY_DOC_ID,
    closeAllDocWatches,
    confineDocPath,
    docList,
    docRead,
    docRevision,
    docWatch,
    docWrite,
    watcherCount,
} from './docStore';
import { makeFileDocId, makePushDocId } from '@slopus/happy-wire';
import { clearDocFocus, requestDocFocus } from './docFocus';

let root: string;
let docsDir: string;

beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'sagemd-root-'));
    docsDir = mkdtempSync(join(tmpdir(), 'sagemd-push-'));
    process.env.SAGE_DOCS_DIR = docsDir;
});

afterEach(() => {
    closeAllDocWatches();
    clearDocFocus();
    delete process.env.SAGE_DOCS_DIR;
    rmSync(root, { recursive: true, force: true });
    rmSync(docsDir, { recursive: true, force: true });
});

describe('confineDocPath', () => {
    it('accepts a normal markdown file', () => {
        writeFileSync(join(root, 'notes.md'), '# hi');
        const result = confineDocPath(root, 'notes.md');
        expect(result.ok).toBe(true);
    });

    it('rejects traversal', () => {
        const result = confineDocPath(root, '../outside.md');
        expect(result).toEqual({ ok: false, error: expect.stringContaining('..') });
    });

    it('rejects an absolute path', () => {
        const result = confineDocPath(root, '/etc/passwd');
        expect(result.ok).toBe(false);
    });

    it('rejects a disallowed extension', () => {
        writeFileSync(join(root, 'secrets.env'), 'TOKEN=1');
        const result = confineDocPath(root, 'secrets.env');
        expect(result.ok).toBe(false);
    });

    it('rejects a symlink that escapes the root', () => {
        const outside = mkdtempSync(join(tmpdir(), 'sagemd-outside-'));
        writeFileSync(join(outside, 'secret.md'), 'private');
        symlinkSync(join(outside, 'secret.md'), join(root, 'link.md'));
        const result = confineDocPath(root, 'link.md');
        expect(result).toEqual({ ok: false, error: expect.stringContaining('symlink') });
        rmSync(outside, { recursive: true, force: true });
    });

    it('rejects a null byte', () => {
        expect(confineDocPath(root, 'a\0b.md').ok).toBe(false);
    });

    it('rejects a directory that looks like a document', () => {
        mkdirSync(join(root, 'weird.md'));
        expect(confineDocPath(root, 'weird.md').ok).toBe(false);
    });
});

describe('docRead', () => {
    it('reads a file document with a derived title', () => {
        writeFileSync(join(root, 'plan.md'), '---\ntitle: The Plan\n---\n\nbody');
        const result = docRead(root, makeFileDocId('plan.md'));
        expect(result.ok).toBe(true);
        expect(result.meta?.title).toBe('The Plan');
        expect(result.content).toContain('body');
    });

    it('refuses an unknown id scheme', () => {
        expect(docRead(root, 'ftp://nope').ok).toBe(false);
    });

    it('reports a missing file as an error, not a throw', () => {
        const result = docRead(root, makeFileDocId('ghost.md'));
        expect(result.ok).toBe(false);
        expect(result.error).toBeTruthy();
    });

    it('gives identical revisions for identical content', () => {
        writeFileSync(join(root, 'a.md'), 'same');
        writeFileSync(join(root, 'b.md'), 'same');
        const a = docRead(root, makeFileDocId('a.md'));
        const b = docRead(root, makeFileDocId('b.md'));
        expect(a.meta?.revision).toBe(b.meta?.revision);
    });

    it('changes revision when content changes', () => {
        const path = join(root, 'c.md');
        writeFileSync(path, 'one');
        const first = docRead(root, makeFileDocId('c.md')).meta?.revision;
        writeFileSync(path, 'two');
        const second = docRead(root, makeFileDocId('c.md')).meta?.revision;
        expect(first).not.toBe(second);
    });
});

describe('docWrite (pushed documents)', () => {
    it('creates, reads back, and marks ephemeral', () => {
        const written = docWrite({ content: '# Generated\n\nrows', title: 'Generated' });
        expect(written.ok).toBe(true);
        const id = written.meta!.id;
        const read = docRead(root, id);
        expect(read.ok).toBe(true);
        expect(read.content).toContain('rows');
        expect(read.meta?.ephemeral).toBe(true);
    });

    it('replaces an existing pushed document in place', () => {
        const first = docWrite({ content: 'v1' });
        const id = first.meta!.id;
        docWrite({ docId: id, content: 'v2' });
        expect(docRead(root, id).content).toBe('v2');
    });

    it('refuses to write through a file document id', () => {
        const result = docWrite({ docId: makeFileDocId('plan.md'), content: 'nope' });
        expect(result.ok).toBe(false);
        expect(result.error).toContain('read-only');
    });

    it('rejects an oversized document', () => {
        const result = docWrite({ content: 'x'.repeat(2 * 1024 * 1024) });
        expect(result.ok).toBe(false);
    });

    it('reports a missing pushed document rather than throwing', () => {
        expect(docRead(root, makePushDocId('does-not-exist')).ok).toBe(false);
    });

    it('refuses an id that would escape the store directory', () => {
        expect(docRead(root, makePushDocId('../../etc/passwd')).ok).toBe(false);
    });
});

describe('docList', () => {
    it('lists markdown files with derived titles, newest first', () => {
        writeFileSync(join(root, 'old.md'), '# Old');
        writeFileSync(join(root, 'new.md'), '---\ntitle: New Thing\n---\n');
        const result = docList(root);
        expect(result.ok).toBe(true);
        const titles = result.docs!.map((d) => d.title);
        expect(titles).toContain('New Thing');
        expect(titles).toContain('Old');
    });

    it('skips node_modules and dotfiles', () => {
        mkdirSync(join(root, 'node_modules', 'pkg'), { recursive: true });
        writeFileSync(join(root, 'node_modules', 'pkg', 'README.md'), '# dep');
        mkdirSync(join(root, '.git'), { recursive: true });
        writeFileSync(join(root, '.git', 'NOTES.md'), '# git');
        writeFileSync(join(root, 'real.md'), '# real');
        const paths = docList(root).docs!.map((d) => d.path);
        expect(paths).toEqual(['real.md']);
    });

    it('includes pushed documents alongside files', () => {
        writeFileSync(join(root, 'file.md'), '# file');
        docWrite({ content: '# pushed', title: 'Pushed' });
        const titles = docList(root).docs!.map((d) => d.title);
        expect(titles).toContain('file');
        expect(titles).toContain('Pushed');
    });

    it('puts shallow documents before deep ones', () => {
        mkdirSync(join(root, 'a', 'b', 'c'), { recursive: true });
        writeFileSync(join(root, 'a', 'b', 'c', 'deep.md'), '# Deep');
        writeFileSync(join(root, 'README.md'), '# Readme');
        const paths = docList(root).docs!.map((d) => d.path);
        expect(paths[0]).toBe('README.md');
    });

    it('skips generated-output directories', () => {
        for (const dir of ['autoresearch-results', 'test-results', 'logs']) {
            mkdirSync(join(root, dir), { recursive: true });
            writeFileSync(join(root, dir, 'output.md'), '# generated');
        }
        writeFileSync(join(root, 'real.md'), '# real');
        expect(docList(root).docs!.map((d) => d.path)).toEqual(['real.md']);
    });

    it('skips CHANGELOG and LICENSE', () => {
        writeFileSync(join(root, 'CHANGELOG.md'), '# Changelog');
        writeFileSync(join(root, 'LICENSE.md'), '# MIT');
        writeFileSync(join(root, 'guide.md'), '# Guide');
        expect(docList(root).docs!.map((d) => d.path)).toEqual(['guide.md']);
    });

    it('spends its budget breadth-first, so a deep folder cannot starve the root', () => {
        mkdirSync(join(root, 'generated'), { recursive: true });
        for (let i = 0; i < 250; i++) {
            writeFileSync(join(root, 'generated', `gen-${i}.md`), `# gen ${i}`);
        }
        writeFileSync(join(root, 'README.md'), '# Readme');
        const paths = docList(root).docs!.map((d) => d.path);
        expect(paths).toContain('README.md');
    });

    it('does not include non-markdown files', () => {
        writeFileSync(join(root, 'script.ts'), 'const x = 1');
        writeFileSync(join(root, 'doc.md'), '# doc');
        expect(docList(root).docs!.map((d) => d.path)).toEqual(['doc.md']);
    });
});

describe('docWatch lifecycle', () => {
    it('returns immediately when the caller revision is already stale', async () => {
        writeFileSync(join(root, 'live.md'), 'first');
        const id = makeFileDocId('live.md');
        const result = await docWatch(root, id, 'a-stale-revision');
        expect(result.ok).toBe(true);
        expect(result.timedOut).toBeFalsy();
        expect(result.meta?.revision).toBe(docRevision('first'));
        expect(watcherCount()).toBe(0);
    });

    it('wakes on a real file change and reports the new revision', async () => {
        const path = join(root, 'live.md');
        writeFileSync(path, 'first');
        const id = makeFileDocId('live.md');
        const current = docRead(root, id).meta!.revision;

        const pending = docWatch(root, id, current);
        await new Promise((r) => setTimeout(r, 50));
        writeFileSync(path, 'second');

        const result = await pending;
        expect(result.ok).toBe(true);
        expect(result.timedOut).toBeFalsy();
        expect(result.meta?.revision).toBe(docRevision('second'));
    }, 10_000);

    it('tears down the watcher once the waiter is served', async () => {
        const path = join(root, 'live.md');
        writeFileSync(path, 'first');
        const id = makeFileDocId('live.md');
        const pending = docWatch(root, id, docRead(root, id).meta!.revision);
        await new Promise((r) => setTimeout(r, 50));
        expect(watcherCount()).toBe(1);
        writeFileSync(path, 'second');
        await pending;
        expect(watcherCount()).toBe(0);
    }, 10_000);

    it('leaks nothing across many open/close cycles', async () => {
        for (let i = 0; i < 20; i++) {
            const name = `doc-${i}.md`;
            const path = join(root, name);
            writeFileSync(path, 'before');
            const id = makeFileDocId(name);
            const pending = docWatch(root, id, docRead(root, id).meta!.revision);
            await new Promise((r) => setTimeout(r, 20));
            writeFileSync(path, `after-${i}`);
            await pending;
        }
        expect(watcherCount()).toBe(0);
    }, 30_000);

    it('shares one watcher between concurrent waiters and closes it once', async () => {
        const path = join(root, 'shared.md');
        writeFileSync(path, 'first');
        const id = makeFileDocId('shared.md');
        const revision = docRead(root, id).meta!.revision;

        const a = docWatch(root, id, revision);
        const b = docWatch(root, id, revision);
        await new Promise((r) => setTimeout(r, 50));
        expect(watcherCount()).toBe(1);

        writeFileSync(path, 'second');
        const [first, second] = await Promise.all([a, b]);
        expect(first.meta?.revision).toBe(second.meta?.revision);
        expect(watcherCount()).toBe(0);
    }, 10_000);

    it('ignores a filesystem event that did not change the content', async () => {
        const path = join(root, 'stable.md');
        writeFileSync(path, 'unchanged');
        const id = makeFileDocId('stable.md');
        const revision = docRead(root, id).meta!.revision;

        const pending = docWatch(root, id, revision);
        await new Promise((r) => setTimeout(r, 60));

        writeFileSync(path, 'unchanged');
        const settled = await Promise.race([
            pending.then(() => 'answered' as const),
            new Promise<'still waiting'>((r) => setTimeout(() => r('still waiting'), 500)),
        ]);
        expect(settled).toBe('still waiting');

        writeFileSync(path, 'actually different');
        const result = await pending;
        expect(result.meta?.revision).toBe(docRevision('actually different'));
    }, 15_000);

    it('reports a deleted document as gone instead of hanging', async () => {
        writeFileSync(join(root, 'doomed.md'), 'here');
        const id = makeFileDocId('doomed.md');
        rmSync(join(root, 'doomed.md'));
        const result = await docWatch(root, id, 'whatever');
        expect(result.gone).toBe(true);
        expect(watcherCount()).toBe(0);
    });

    it('wakes a watcher when a pushed document is rewritten', async () => {
        const created = docWrite({ content: 'v1' });
        const id = created.meta!.id;
        const pending = docWatch(root, id, created.meta!.revision);
        await new Promise((r) => setTimeout(r, 20));
        docWrite({ docId: id, content: 'v2' });
        const result = await pending;
        expect(result.meta?.revision).toBe(docRevision('v2'));
        expect(watcherCount()).toBe(0);
    }, 10_000);

    it('interrupts a parked hold when an agent opens another document', async () => {
        writeFileSync(join(root, 'a.md'), 'a');
        writeFileSync(join(root, 'b.md'), '# B');
        const watching = makeFileDocId('a.md');
        const started = Date.now();

        const pending = docWatch(root, watching, docRead(root, watching).meta!.revision, 'session-1');
        await new Promise((r) => setTimeout(r, 50));
        requestDocFocus('session-1', docRead(root, makeFileDocId('b.md')).meta!);

        const result = await pending;
        expect(result.focus?.id).toBe(makeFileDocId('b.md'));
        expect(Date.now() - started).toBeLessThan(2_000);
        expect(watcherCount()).toBe(0);
    }, 10_000);

    it('delivers a focus request that was already parked before the watch', async () => {
        writeFileSync(join(root, 'a.md'), 'a');
        writeFileSync(join(root, 'b.md'), '# B');
        requestDocFocus('session-2', docRead(root, makeFileDocId('b.md')).meta!);
        const result = await docWatch(root, makeFileDocId('a.md'), undefined, 'session-2');
        expect(result.focus?.id).toBe(makeFileDocId('b.md'));
        expect(watcherCount()).toBe(0);
    });

    it('serves a focus-only watch with no document to read', async () => {
        writeFileSync(join(root, 'target.md'), '# Target');
        const pending = docWatch(root, FOCUS_ONLY_DOC_ID, undefined, 'session-focus');
        await new Promise((r) => setTimeout(r, 40));
        requestDocFocus('session-focus', docRead(root, makeFileDocId('target.md')).meta!);

        const result = await pending;
        expect(result.ok).toBe(true);
        expect(result.gone).toBeFalsy();
        expect(result.focus?.id).toBe(makeFileDocId('target.md'));
        expect(watcherCount()).toBe(0);
    }, 10_000);

    it('answers a focus-only watch immediately when one is already parked', async () => {
        writeFileSync(join(root, 'target.md'), '# Target');
        requestDocFocus('session-parked', docRead(root, makeFileDocId('target.md')).meta!);
        const result = await docWatch(root, FOCUS_ONLY_DOC_ID, undefined, 'session-parked');
        expect(result.focus?.id).toBe(makeFileDocId('target.md'));
    });

    it('closeAllDocWatches drains everything', async () => {
        writeFileSync(join(root, 'a.md'), 'a');
        writeFileSync(join(root, 'b.md'), 'b');
        const pendingA = docWatch(root, makeFileDocId('a.md'), docRevision('a'));
        const pendingB = docWatch(root, makeFileDocId('b.md'), docRevision('b'));
        await new Promise((r) => setTimeout(r, 50));
        expect(watcherCount()).toBe(2);
        closeAllDocWatches();
        expect(watcherCount()).toBe(0);
        await expect(pendingA).resolves.toBeTruthy();
        await expect(pendingB).resolves.toBeTruthy();
    }, 10_000);
});
