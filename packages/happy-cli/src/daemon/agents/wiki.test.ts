import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, symlinkSync, rmSync, realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { validateWikiPath, resolveWikiRoot, wikiList, wikiRead, wikiSearch } from './wiki';
import { WIKI_PATH_MAX_BYTES, WIKI_READ_MAX_BYTES } from '@slopus/happy-wire';

let project: string;
let outside: string;
let wikiDir: string;
let hasSymlinks = true;

beforeAll(() => {
  project = realpathSync(mkdtempSync(join(tmpdir(), 'wiki-unit-proj-')));
  outside = realpathSync(mkdtempSync(join(tmpdir(), 'wiki-unit-out-')));
  wikiDir = join(project, 'wiki');
  mkdirSync(join(wikiDir, 'pages'), { recursive: true });
  writeFileSync(join(wikiDir, 'index.md'), '# Index\nCatalog of pages\n[[deep-page]]\n');
  writeFileSync(join(wikiDir, 'pages', 'deep-page.md'), '# Deep page\nthe MAGICWORD lives here\n');
  writeFileSync(join(wikiDir, 'notes.txt'), 'plain notes with magicword too\n');
  writeFileSync(join(wikiDir, 'binary.png'), 'not markdown');
  writeFileSync(join(wikiDir, 'big.md'), 'x'.repeat(WIKI_READ_MAX_BYTES + 1024));
  writeFileSync(join(project, 'secret-root.md'), 'PROJECT SECRET\n');
  writeFileSync(join(outside, 'secret.md'), 'OUTSIDE SECRET\n');
  try {
    symlinkSync(join(outside, 'secret.md'), join(wikiDir, 'escape.md'));
    symlinkSync(outside, join(wikiDir, 'outdir'));
  } catch {
    hasSymlinks = false;
  }
});

afterAll(() => {
  for (const dir of [project, outside]) {
    try { rmSync(dir, { recursive: true, force: true }); } catch {  }
  }
});

describe('validateWikiPath (register_wiki gate)', () => {
  it('accepts a plain relative folder and normalizes it', () => {
    expect(validateWikiPath(project, 'wiki')).toEqual({ ok: true, path: 'wiki' });
    expect(validateWikiPath(project, './wiki/')).toEqual({ ok: true, path: 'wiki' });
    expect(validateWikiPath(project, 'docs/wiki')).toEqual({ ok: true, path: 'docs/wiki' });
  });

  it('rejects absolute paths', () => {
    const res = validateWikiPath(project, '/etc');
    expect(res.ok).toBe(false);
    expect((res as any).error).toMatch(/RELATIVE/);
    expect(validateWikiPath(project, outside).ok).toBe(false);
  });

  it('rejects traversal in every position', () => {
    for (const p of ['../outside', 'wiki/../../etc', '..', 'a/../../b', '..\\win']) {
      const res = validateWikiPath(project, p);
      expect(res.ok, `expected ${p} to be rejected`).toBe(false);
    }
  });

  it('rejects a symlink that escapes the project root', () => {
    if (!hasSymlinks) return;
    const res = validateWikiPath(project, 'wiki/outdir');
    expect(res.ok).toBe(false);
    expect((res as any).error).toMatch(/symlink/);
  });

  it('rejects an over-cap path', () => {
    const res = validateWikiPath(project, 'w'.repeat(WIKI_PATH_MAX_BYTES + 1));
    expect(res.ok).toBe(false);
    expect((res as any).error).toMatch(/too long/);
  });

  it('rejects empty / null-byte / no-project cases', () => {
    expect(validateWikiPath(project, '   ').ok).toBe(false);
    expect(validateWikiPath(project, 'wiki\0evil').ok).toBe(false);
    expect(validateWikiPath('', 'wiki').ok).toBe(false);
  });

  it('accepts a not-yet-created folder (agent may register before writing)', () => {
    expect(validateWikiPath(project, 'future-wiki')).toEqual({ ok: true, path: 'future-wiki' });
  });
});

describe('resolveWikiRoot', () => {
  it('fails cleanly when no wiki is registered', () => {
    const res = resolveWikiRoot(project, undefined);
    expect(res).toEqual({ ok: false, error: 'this agent has no registered wiki' });
  });

  it('fails when the registered folder is missing or not a directory', () => {
    expect(resolveWikiRoot(project, 'nope').ok).toBe(false);
    expect(resolveWikiRoot(project, 'secret-root.md').ok).toBe(false);
  });

  it('resolves a real wiki folder', () => {
    const res = resolveWikiRoot(project, 'wiki');
    expect(res.ok).toBe(true);
    expect((res as any).root).toBe(realpathSync(wikiDir));
  });
});

describe('wikiList', () => {
  it('lists .md/.txt recursively and skips everything else', () => {
    const res = wikiList(realpathSync(wikiDir));
    expect(res.ok).toBe(true);
    const paths = (res.files ?? []).map((f) => f.path);
    expect(paths).toContain('index.md');
    expect(paths).toContain('notes.txt');
    expect(paths).toContain('pages/deep-page.md');
    expect(paths).not.toContain('binary.png');
    for (const f of res.files ?? []) {
      expect(typeof f.size).toBe('number');
      expect(typeof f.mtime).toBe('number');
    }
  });

  it('does not surface files reachable only through escaping symlinks', () => {
    if (!hasSymlinks) return;
    const res = wikiList(realpathSync(wikiDir));
    const paths = (res.files ?? []).map((f) => f.path);
    expect(paths).not.toContain('escape.md');
    expect(paths.some((p) => p.startsWith('outdir/'))).toBe(false);
  });
});

describe('wikiRead', () => {
  it('reads a confined markdown file', () => {
    const res = wikiRead(realpathSync(wikiDir), 'pages/deep-page.md');
    expect(res.ok).toBe(true);
    expect(res.content).toContain('MAGICWORD');
    expect(res.truncated).toBe(false);
  });

  it('rejects traversal out of the wiki root', () => {
    for (const p of ['../secret-root.md', '../../etc/passwd', 'pages/../../secret-root.md']) {
      const res = wikiRead(realpathSync(wikiDir), p);
      expect(res.ok, `expected ${p} to be rejected`).toBe(false);
    }
  });

  it('rejects absolute paths', () => {
    const res = wikiRead(realpathSync(wikiDir), join(outside, 'secret.md'));
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/relative/i);
  });

  it('rejects non-.md/.txt files', () => {
    const res = wikiRead(realpathSync(wikiDir), 'binary.png');
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/\.md/);
  });

  it('rejects a symlink escaping the wiki root', () => {
    if (!hasSymlinks) return;
    const res = wikiRead(realpathSync(wikiDir), 'escape.md');
    expect(res.ok).toBe(false);
    expect(res.content).toBeUndefined();
  });

  it('byte-caps an oversized file and flags it truncated', () => {
    const res = wikiRead(realpathSync(wikiDir), 'big.md');
    expect(res.ok).toBe(true);
    expect(res.truncated).toBe(true);
    expect(Buffer.byteLength(res.content ?? '', 'utf8')).toBeLessThanOrEqual(WIKI_READ_MAX_BYTES);
    expect(res.size).toBeGreaterThan(WIKI_READ_MAX_BYTES);
  });

  it('fails cleanly on a missing file', () => {
    const res = wikiRead(realpathSync(wikiDir), 'ghost.md');
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/not found/);
  });
});

describe('wikiSearch', () => {
  it('matches content case-insensitively with 1-based line numbers', () => {
    const res = wikiSearch(realpathSync(wikiDir), 'magicword');
    expect(res.ok).toBe(true);
    const contentHits = (res.hits ?? []).filter((h) => h.line > 0);
    expect(contentHits.map((h) => h.path).sort()).toEqual(['notes.txt', 'pages/deep-page.md']);
    const deep = contentHits.find((h) => h.path === 'pages/deep-page.md')!;
    expect(deep.line).toBe(2);
    expect(deep.text).toContain('MAGICWORD');
  });

  it('matches filenames as line 0 hits', () => {
    const res = wikiSearch(realpathSync(wikiDir), 'deep-page');
    expect((res.hits ?? []).some((h) => h.line === 0 && h.path === 'pages/deep-page.md')).toBe(true);
  });

  it('returns ALL filename hits before any content hit (two-pass, never starved)', () => {
    const res = wikiSearch(realpathSync(wikiDir), 'deep');
    expect(res.ok).toBe(true);
    const hits = res.hits ?? [];
    const firstContentIdx = hits.findIndex((h) => h.line > 0);
    const lastNameIdx = hits.map((h) => h.line).lastIndexOf(0);
    expect(lastNameIdx).toBeGreaterThanOrEqual(0);
    expect(firstContentIdx).toBeGreaterThan(lastNameIdx);
    expect(hits.some((h) => h.line === 0 && h.path === 'pages/deep-page.md')).toBe(true);
    expect(hits.some((h) => h.line > 0 && h.path === 'index.md')).toBe(true);
  });

  it('never reaches outside the wiki root', () => {
    const res = wikiSearch(realpathSync(wikiDir), 'SECRET');
    expect(res.ok).toBe(true);
    expect(res.hits ?? []).toHaveLength(0);
  });

  it('enforces query length bounds', () => {
    expect(wikiSearch(realpathSync(wikiDir), 'a').ok).toBe(false);
    expect(wikiSearch(realpathSync(wikiDir), 'q'.repeat(129)).ok).toBe(false);
  });
});
