import { readdirSync, readFileSync, realpathSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { isAbsolute, join, resolve, sep, dirname, extname, relative } from 'node:path';
import {
  WIKI_PATH_MAX_BYTES,
  WIKI_READ_MAX_BYTES,
  WIKI_LIST_MAX_FILES,
  WIKI_SEARCH_MAX_HITS,
  WIKI_QUERY_MIN_CHARS,
  WIKI_QUERY_MAX_CHARS,
  WIKI_HIT_TEXT_MAX_CHARS,
  WIKI_ALLOWED_EXTENSIONS,
} from '@slopus/happy-wire';
import type { WikiFileEntry, WikiListResult, WikiReadResult, WikiSearchResult, WikiSearchHit } from '@slopus/happy-wire';

const WIKI_MAX_DEPTH = 12;

function isAllowedExtension(p: string): boolean {
  return (WIKI_ALLOWED_EXTENSIONS as readonly string[]).includes(extname(p).toLowerCase());
}

function realpathIfExists(p: string): string {
  try {
    return realpathSync(p);
  } catch {
    return p;
  }
}

function isWithin(root: string, target: string): boolean {
  if (target === root) return true;
  return target.startsWith(root.endsWith(sep) ? root : root + sep);
}

function existingAncestorEscapes(rootReal: string, abs: string): boolean {
  let cur = abs;
  while (cur !== rootReal && isWithin(rootReal, cur)) {
    try {
      return !isWithin(rootReal, realpathSync(cur));
    } catch {
      const parent = dirname(cur);
      if (parent === cur) break;
      cur = parent;
    }
  }
  return false;
}

export type WikiPathValidation = { ok: true; path: string } | { ok: false; error: string };

export function validateWikiPath(projectPath: string, rawPath: string): WikiPathValidation {
  if (!projectPath) return { ok: false, error: 'the agent card has no projectPath; cannot register a wiki' };
  if (typeof rawPath !== 'string') return { ok: false, error: 'path is required' };

  const trimmed = rawPath.trim();
  if (!trimmed) return { ok: false, error: 'path is required' };

  const bytes = Buffer.byteLength(trimmed, 'utf8');
  if (bytes > WIKI_PATH_MAX_BYTES) {
    return { ok: false, error: `path too long (${bytes} bytes > ${WIKI_PATH_MAX_BYTES} cap); shorten it` };
  }
  if (trimmed.includes('\0')) return { ok: false, error: 'path contains a null byte' };
  if (isAbsolute(trimmed) || /^[a-zA-Z]:[\\/]/.test(trimmed)) {
    return { ok: false, error: 'path must be RELATIVE to the project root (absolute paths are rejected)' };
  }

  const segments = trimmed.split(/[\\/]+/).filter((s) => s.length > 0 && s !== '.');
  if (segments.length === 0) return { ok: false, error: 'path must name a folder inside the project root' };
  if (segments.some((s) => s === '..')) {
    return { ok: false, error: 'path must not traverse out of the project root ("..")' };
  }

  const rootReal = realpathIfExists(resolve(projectPath));
  const abs = resolve(rootReal, segments.join(sep));
  if (!isWithin(rootReal, abs)) {
    return { ok: false, error: 'path resolves outside the project root' };
  }
  if (existingAncestorEscapes(rootReal, abs)) {
    return { ok: false, error: 'path escapes the project root through a symlink' };
  }

  return { ok: true, path: segments.join('/') };
}

export type WikiRootResolution = { ok: true; root: string } | { ok: false; error: string };

export function resolveWikiRoot(projectPath: string, wikiPath: string | undefined): WikiRootResolution {
  if (!wikiPath) return { ok: false, error: 'this agent has no registered wiki' };
  const validated = validateWikiPath(projectPath, wikiPath);
  if (!validated.ok) return { ok: false, error: validated.error };

  const rootReal = realpathIfExists(resolve(projectPath));
  const abs = resolve(rootReal, validated.path.split('/').join(sep));
  let real: string;
  try {
    real = realpathSync(abs);
  } catch {
    return { ok: false, error: `registered wiki folder not found: ${validated.path}` };
  }
  if (!isWithin(rootReal, real)) {
    return { ok: false, error: 'registered wiki folder escapes the project root' };
  }
  try {
    if (!statSync(real).isDirectory()) return { ok: false, error: `registered wiki path is not a directory: ${validated.path}` };
  } catch {
    return { ok: false, error: `registered wiki folder not readable: ${validated.path}` };
  }
  return { ok: true, root: real };
}

function confineFile(root: string, rawPath: string): { ok: true; abs: string } | { ok: false; error: string } {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return { ok: false, error: 'path is required' };
  const trimmed = rawPath.trim();
  if (Buffer.byteLength(trimmed, 'utf8') > WIKI_PATH_MAX_BYTES) return { ok: false, error: 'path too long' };
  if (trimmed.includes('\0')) return { ok: false, error: 'path contains a null byte' };
  if (isAbsolute(trimmed) || /^[a-zA-Z]:[\\/]/.test(trimmed)) return { ok: false, error: 'path must be relative to the wiki root' };

  const segments = trimmed.split(/[\\/]+/).filter((s) => s.length > 0 && s !== '.');
  if (segments.length === 0) return { ok: false, error: 'path is required' };
  if (segments.some((s) => s === '..')) return { ok: false, error: 'path must not traverse out of the wiki root ("..")' };
  if (!isAllowedExtension(segments[segments.length - 1])) {
    return { ok: false, error: `only ${WIKI_ALLOWED_EXTENSIONS.join(' / ')} files are readable through the wiki panel` };
  }

  const abs = resolve(root, segments.join(sep));
  if (!isWithin(root, abs)) return { ok: false, error: 'path resolves outside the wiki root' };

  let real: string;
  try {
    real = realpathSync(abs);
  } catch {
    return { ok: false, error: `file not found: ${segments.join('/')}` };
  }
  if (!isWithin(root, real)) return { ok: false, error: 'path escapes the wiki root through a symlink' };
  try {
    if (!statSync(real).isFile()) return { ok: false, error: 'not a file' };
  } catch {
    return { ok: false, error: 'file not readable' };
  }
  return { ok: true, abs: real };
}

function relPosix(root: string, abs: string): string {
  return relative(root, abs).split(sep).join('/');
}

export function wikiList(root: string): WikiListResult {
  const files: WikiFileEntry[] = [];
  let truncated = false;

  const walk = (dir: string, depth: number): void => {
    if (truncated || depth > WIKI_MAX_DEPTH) return;
    let entries: ReturnType<typeof readdirSync>;
    try {
      entries = readdirSync(dir, { withFileTypes: true }) as any;
    } catch {
      return;
    }
    for (const entry of entries as any[]) {
      if (files.length >= WIKI_LIST_MAX_FILES) { truncated = true; return; }
      const abs = join(dir, entry.name);
      let real: string;
      try {
        real = realpathSync(abs);
      } catch {
        continue;
      }
      if (!isWithin(root, real)) continue;
      let st;
      try {
        st = statSync(real);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        walk(real, depth + 1);
        if (truncated) return;
        continue;
      }
      if (!st.isFile()) continue;
      if (!isAllowedExtension(entry.name)) continue;
      files.push({ path: relPosix(root, abs), size: st.size, mtime: Math.round(st.mtimeMs) });
    }
  };

  walk(root, 0);
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { ok: true, files, truncated };
}

export function wikiRead(root: string, relPath: string): WikiReadResult {
  const confined = confineFile(root, relPath);
  if (!confined.ok) return { ok: false, error: confined.error };
  try {
    const size = statSync(confined.abs).size;
    if (size <= WIKI_READ_MAX_BYTES) {
      return { ok: true, content: readFileSync(confined.abs, 'utf8'), truncated: false, size };
    }
    const buf = Buffer.alloc(WIKI_READ_MAX_BYTES);
    const fd = openSync(confined.abs, 'r');
    try {
      readSync(fd, buf, 0, WIKI_READ_MAX_BYTES, 0);
    } finally {
      closeSync(fd);
    }
    return { ok: true, content: buf.toString('utf8'), truncated: true, size };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export function wikiSearch(root: string, rawQuery: string): WikiSearchResult {
  const query = (rawQuery ?? '').trim();
  if (query.length < WIKI_QUERY_MIN_CHARS) {
    return { ok: false, error: `query must be at least ${WIKI_QUERY_MIN_CHARS} characters` };
  }
  if (query.length > WIKI_QUERY_MAX_CHARS) {
    return { ok: false, error: `query must be at most ${WIKI_QUERY_MAX_CHARS} characters` };
  }

  const listed = wikiList(root);
  if (!listed.ok || !listed.files) return { ok: false, error: listed.error ?? 'wiki listing failed' };

  const needle = query.toLowerCase();
  let truncated = listed.truncated === true;

  const hits: WikiSearchHit[] = [];
  for (const file of listed.files) {
    if (!file.path.toLowerCase().includes(needle)) continue;
    hits.push({ path: file.path, line: 0, text: file.path });
    if (hits.length >= WIKI_SEARCH_MAX_HITS) { truncated = true; break; }
  }

  for (const file of listed.files) {
    if (hits.length >= WIKI_SEARCH_MAX_HITS) { truncated = true; break; }
    if (file.size > WIKI_READ_MAX_BYTES) continue;
    let content: string;
    try {
      content = readFileSync(resolve(root, file.path.split('/').join(sep)), 'utf8');
    } catch {
      continue;
    }
    const lines = content.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].toLowerCase().includes(needle)) continue;
      hits.push({ path: file.path, line: i + 1, text: lines[i].trim().slice(0, WIKI_HIT_TEXT_MAX_CHARS) });
      if (hits.length >= WIKI_SEARCH_MAX_HITS) { truncated = true; break; }
    }
    if (truncated) break;
  }

  return { ok: true, hits, truncated };
}
