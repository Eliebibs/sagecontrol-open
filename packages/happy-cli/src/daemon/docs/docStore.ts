import { createHash } from 'node:crypto';
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  statSync,
  watch,
  writeFileSync,
  type FSWatcher,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { randomUUID } from 'node:crypto';

import {
  DOC_ALLOWED_EXTENSIONS,
  DOC_ID_MAX_BYTES,
  DOC_LIST_MAX,
  DOC_PATH_MAX_BYTES,
  DOC_PUSH_STORE_MAX_BYTES,
  DOC_PUSH_STORE_MAX_DOCS,
  DOC_READ_MAX_BYTES,
  DOC_TITLE_MAX_CHARS,
  DOC_WATCH_DEBOUNCE_MS,
  DOC_WATCH_HOLD_MS,
  DOC_WRITE_MAX_BYTES,
  deriveDocTitle,
  fileDocPath,
  isFileDocId,
  isPushDocId,
  makeFileDocId,
  makePushDocId,
  type DocListResult,
  type DocMeta,
  type DocReadResult,
  type DocWatchResult,
  type DocWriteResult,
} from '@slopus/happy-wire';
import { onDocFocus, takeDocFocus } from './docFocus';

const DOC_MAX_DEPTH = 8;

const SKIP_DIRS = new Set([
  'node_modules', '.git', '.next', 'dist', 'build', '.expo', '.venv',
  '__pycache__', 'target', 'vendor', '.cache', 'coverage', '.turbo',
  'autoresearch-results', 'test-results', '.ui-check', 'screenshots',
  'snapshots', '__snapshots__', 'fixtures', 'logs', 'tmp',
]);

const SKIP_FILE_PATTERNS = [
  /^CHANGELOG\.md$/i,
  /^LICEN[CS]E(\.md)?$/i,
  /\.min\.md$/i,
];

function pushStoreDir(): string {
  return process.env.SAGE_DOCS_DIR || join(homedir(), '.sagecontrol', 'docs');
}

function isAllowedExtension(p: string): boolean {
  return (DOC_ALLOWED_EXTENSIONS as readonly string[]).includes(extname(p).toLowerCase());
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

function relPosix(root: string, abs: string): string {
  return relative(root, abs).split(sep).join('/');
}

export function docRevision(content: string): string {
  return createHash('sha256').update(content).digest('hex').slice(0, 16);
}

type Confined = { ok: true; abs: string; rel: string } | { ok: false; error: string };

export function confineDocPath(root: string, rawPath: string): Confined {
  if (typeof rawPath !== 'string' || !rawPath.trim()) return { ok: false, error: 'path is required' };
  const trimmed = rawPath.trim();
  if (Buffer.byteLength(trimmed, 'utf8') > DOC_PATH_MAX_BYTES) return { ok: false, error: 'path too long' };
  if (trimmed.includes('\0')) return { ok: false, error: 'path contains a null byte' };
  if (isAbsolute(trimmed) || /^[a-zA-Z]:[\\/]/.test(trimmed)) {
    return { ok: false, error: 'path must be relative to the project root' };
  }

  const segments = trimmed.split(/[\\/]+/).filter((s) => s.length > 0 && s !== '.');
  if (segments.length === 0) return { ok: false, error: 'path is required' };
  if (segments.some((s) => s === '..')) return { ok: false, error: 'path must not traverse out of the project root ("..")' };
  if (!isAllowedExtension(segments[segments.length - 1])) {
    return { ok: false, error: `only ${DOC_ALLOWED_EXTENSIONS.join(' / ')} files open as documents` };
  }

  const rootReal = realpathIfExists(resolve(root));
  const abs = resolve(rootReal, segments.join(sep));
  if (!isWithin(rootReal, abs)) return { ok: false, error: 'path resolves outside the project root' };

  let real: string;
  try {
    real = realpathSync(abs);
  } catch {
    return { ok: false, error: `file not found: ${segments.join('/')}` };
  }
  if (!isWithin(rootReal, real)) return { ok: false, error: 'path escapes the project root through a symlink' };
  try {
    if (!statSync(real).isFile()) return { ok: false, error: 'not a file' };
  } catch {
    return { ok: false, error: 'file not readable' };
  }
  return { ok: true, abs: real, rel: segments.join('/') };
}

type PushRecord = { id: string; title: string; content: string; updatedAt: number };

function pushPath(id: string): string {
  const uuid = id.slice('push:'.length);
  if (!/^[a-zA-Z0-9-]{1,64}$/.test(uuid)) throw new Error('invalid pushed document id');
  return join(pushStoreDir(), `${uuid}.json`);
}

function readPush(id: string): PushRecord | null {
  try {
    const parsed = JSON.parse(readFileSync(pushPath(id), 'utf8')) as Partial<PushRecord>;
    if (typeof parsed.content !== 'string') return null;
    return {
      id,
      title: typeof parsed.title === 'string' ? parsed.title : 'Untitled',
      content: parsed.content,
      updatedAt: typeof parsed.updatedAt === 'number' ? parsed.updatedAt : 0,
    };
  } catch {
    return null;
  }
}

function evictPushStore(): void {
  const dir = pushStoreDir();
  if (!existsSync(dir)) return;
  let entries: Array<{ path: string; size: number; mtime: number }> = [];
  try {
    entries = readdirSync(dir)
      .filter((name) => name.endsWith('.json'))
      .map((name) => {
        const path = join(dir, name);
        const st = statSync(path);
        return { path, size: st.size, mtime: st.mtimeMs };
      })
      .sort((a, b) => a.mtime - b.mtime);
  } catch {
    return;
  }
  let totalBytes = entries.reduce((sum, e) => sum + e.size, 0);
  let count = entries.length;
  for (const entry of entries) {
    if (count <= DOC_PUSH_STORE_MAX_DOCS && totalBytes <= DOC_PUSH_STORE_MAX_BYTES) break;
    try {
      rmSync(entry.path);
      count -= 1;
      totalBytes -= entry.size;
    } catch {
    }
  }
}

export function docWrite(params: { docId?: string; title?: string; content: string }): DocWriteResult {
  const { content } = params;
  if (typeof content !== 'string') return { ok: false, error: 'content is required' };
  const bytes = Buffer.byteLength(content, 'utf8');
  if (bytes > DOC_WRITE_MAX_BYTES) {
    return { ok: false, error: `document too large (${bytes} bytes > ${DOC_WRITE_MAX_BYTES} cap)` };
  }
  if (params.docId && !isPushDocId(params.docId)) {
    return { ok: false, error: 'only pushed documents can be written; file documents are read-only' };
  }

  const id = params.docId ?? makePushDocId(randomUUID());
  const title = (params.title?.trim() || deriveDocTitle(content, 'Untitled')).slice(0, DOC_TITLE_MAX_CHARS);
  const record: PushRecord = { id, title, content, updatedAt: Date.now() };

  try {
    mkdirSync(pushStoreDir(), { recursive: true, mode: 0o700 });
    const path = pushPath(id);
    const temporary = `${path}.tmp`;
    writeFileSync(temporary, JSON.stringify(record), { mode: 0o600 });
    renameSync(temporary, path);
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
  evictPushStore();
  notifyDocChanged(id, docRevision(content), true);

  return {
    ok: true,
    meta: {
      id,
      title,
      revision: docRevision(content),
      size: bytes,
      updatedAt: record.updatedAt,
      ephemeral: true,
    },
  };
}

function readFileDoc(root: string, id: string): DocReadResult {
  const rel = fileDocPath(id);
  if (rel === null) return { ok: false, error: 'not a file document id' };
  const confined = confineDocPath(root, rel);
  if (!confined.ok) return { ok: false, error: confined.error };

  try {
    const st = statSync(confined.abs);
    let content: string;
    let truncated = false;
    if (st.size <= DOC_READ_MAX_BYTES) {
      content = readFileSync(confined.abs, 'utf8');
    } else {
      const buffer = Buffer.alloc(DOC_READ_MAX_BYTES);
      const fd = openSync(confined.abs, 'r');
      try {
        readSync(fd, buffer, 0, DOC_READ_MAX_BYTES, 0);
      } finally {
        closeSync(fd);
      }
      content = buffer.toString('utf8');
      truncated = true;
    }
    return {
      ok: true,
      content,
      truncated,
      meta: {
        id,
        title: deriveDocTitle(content, confined.rel.split('/').pop() ?? confined.rel),
        revision: docRevision(content),
        path: confined.rel,
        size: st.size,
        updatedAt: Math.round(st.mtimeMs),
      },
    };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : String(error) };
  }
}

function readPushDoc(id: string): DocReadResult {
  const record = readPush(id);
  if (!record) return { ok: false, error: 'document not found' };
  return {
    ok: true,
    content: record.content,
    truncated: false,
    meta: {
      id,
      title: record.title,
      revision: docRevision(record.content),
      size: Buffer.byteLength(record.content, 'utf8'),
      updatedAt: record.updatedAt,
      ephemeral: true,
    },
  };
}

export function docRead(root: string, docId: string): DocReadResult {
  if (typeof docId !== 'string' || !docId) return { ok: false, error: 'docId is required' };
  if (Buffer.byteLength(docId, 'utf8') > DOC_ID_MAX_BYTES) return { ok: false, error: 'docId too long' };
  if (isPushDocId(docId)) return readPushDoc(docId);
  if (isFileDocId(docId)) return readFileDoc(root, docId);
  return { ok: false, error: 'unknown document id' };
}

export function docMeta(root: string, docId: string): DocMeta | null {
  const result = docRead(root, docId);
  return result.ok && result.meta ? result.meta : null;
}

export function docList(root: string): DocListResult {
  const docs: DocMeta[] = [];
  let truncated = false;
  const rootReal = realpathIfExists(resolve(root));

  const headOf = (abs: string, size: number): string => {
    const want = Math.min(size, 4096);
    if (want === 0) return '';
    const buffer = Buffer.alloc(want);
    const fd = openSync(abs, 'r');
    try {
      readSync(fd, buffer, 0, want, 0);
    } finally {
      closeSync(fd);
    }
    return buffer.toString('utf8');
  };

  const queue: Array<{ dir: string; depth: number }> = [];

  const walk = (dir: string, depth: number): void => {
    if (truncated || depth > DOC_MAX_DEPTH) return;
    let entries: any[];
    try {
      entries = readdirSync(dir, { withFileTypes: true }) as any[];
    } catch {
      return;
    }
    for (const entry of entries) {
      if (docs.length >= DOC_LIST_MAX) { truncated = true; return; }
      if (entry.name.startsWith('.')) continue;
      const abs = join(dir, entry.name);
      let real: string;
      try {
        real = realpathSync(abs);
      } catch {
        continue;
      }
      if (!isWithin(rootReal, real)) continue;
      let st;
      try {
        st = statSync(real);
      } catch {
        continue;
      }
      if (st.isDirectory()) {
        if (SKIP_DIRS.has(entry.name)) continue;
        queue.push({ dir: real, depth: depth + 1 });
        continue;
      }
      if (!st.isFile() || !isAllowedExtension(entry.name)) continue;
      if (SKIP_FILE_PATTERNS.some((pattern) => pattern.test(entry.name))) continue;
      const rel = relPosix(rootReal, real);
      let head = '';
      try {
        head = headOf(real, st.size);
      } catch {
        continue;
      }
      docs.push({
        id: makeFileDocId(rel),
        title: deriveDocTitle(head, entry.name),
        revision: docRevision(head),
        path: rel,
        size: st.size,
        updatedAt: Math.round(st.mtimeMs),
      });
    }
  };

  try {
    walk(rootReal, 0);
    while (queue.length && !truncated) {
      const next = queue.shift()!;
      walk(next.dir, next.depth);
    }
  } catch {
  }

  try {
    const dir = pushStoreDir();
    if (existsSync(dir)) {
      for (const name of readdirSync(dir)) {
        if (!name.endsWith('.json')) continue;
        const record = readPush(makePushDocId(name.replace(/\.json$/, '')));
        if (!record) continue;
        docs.push({
          id: record.id,
          title: record.title,
          revision: docRevision(record.content),
          size: Buffer.byteLength(record.content, 'utf8'),
          updatedAt: record.updatedAt,
          ephemeral: true,
        });
      }
    }
  } catch {
  }

  const depthOf = (doc: DocMeta): number => (doc.path ? doc.path.split('/').length : 0);
  docs.sort((a, b) => {
    if (!!a.ephemeral !== !!b.ephemeral) return a.ephemeral ? -1 : 1;
    const byDepth = depthOf(a) - depthOf(b);
    if (byDepth !== 0) return byDepth;
    return b.updatedAt - a.updatedAt;
  });
  return { ok: true, docs, truncated };
}

type Waiter = { resolve: (result: DocWatchResult) => void; timer: NodeJS.Timeout };

type WatchEntry = {
  watcher: FSWatcher | null;
  waiters: Set<Waiter>;
  debounce: NodeJS.Timeout | null;
  lastRevision: string | null;
};

const watches = new Map<string, WatchEntry>();

export function watcherCount(): number {
  return watches.size;
}

function notifyDocChanged(docId: string, revision: string | null, force = false): void {
  const entry = watches.get(docId);
  if (!entry) return;
  if (!force && revision !== null && revision === entry.lastRevision) return;
  if (revision !== null) entry.lastRevision = revision;
  const waiters = [...entry.waiters];
  entry.waiters.clear();
  for (const waiter of waiters) {
    clearTimeout(waiter.timer);
    waiter.resolve({ ok: true });
  }
  closeIfIdle(docId);
}

function closeIfIdle(docId: string): void {
  const entry = watches.get(docId);
  if (!entry || entry.waiters.size > 0) return;
  if (entry.debounce) clearTimeout(entry.debounce);
  try {
    entry.watcher?.close();
  } catch {
  }
  watches.delete(docId);
}

function ensureWatch(docId: string, abs: string | null, currentRevision: string | null): WatchEntry {
  let entry = watches.get(docId);
  if (entry) return entry;
  entry = { watcher: null, waiters: new Set(), debounce: null, lastRevision: currentRevision };
  watches.set(docId, entry);
  if (abs) {
    try {
      const directory = dirname(abs);
      const base = abs.split(sep).pop();
      entry.watcher = watch(directory, (_event, filename) => {
        if (filename && filename.toString() !== base) return;
        const current = watches.get(docId);
        if (!current) return;
        if (current.debounce) clearTimeout(current.debounce);
        current.debounce = setTimeout(() => {
          const live = watches.get(docId);
          if (live) live.debounce = null;
          let observed: string | null = null;
          try {
            observed = docRevision(readFileSync(abs, 'utf8'));
          } catch {
          }
          notifyDocChanged(docId, observed, observed === null);
        }, DOC_WATCH_DEBOUNCE_MS);
      });
      entry.watcher.on('error', () => {
        notifyDocChanged(docId, null, true);
      });
    } catch {
      entry.watcher = null;
    }
  }
  return entry;
}

export const FOCUS_ONLY_DOC_ID = '__focus__';

function waitForFocusOnly(sessionId: string): Promise<DocWatchResult> {
  return new Promise<DocWatchResult>((resolve) => {
    let settled = false;
    const finish = (result: DocWatchResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      unsubscribe();
      resolve(result);
    };
    const timer = setTimeout(() => finish({ ok: true, timedOut: true }), DOC_WATCH_HOLD_MS);
    const unsubscribe = onDocFocus(sessionId, () => {
      const focus = takeDocFocus(sessionId);
      finish(focus ? { ok: true, focus } : { ok: true, timedOut: true });
    });
  });
}

export async function docWatch(
  root: string,
  docId: string,
  revision?: string,
  sessionId?: string,
): Promise<DocWatchResult> {
  if (typeof docId !== 'string' || !docId) return { ok: false, error: 'docId is required' };

  const parkedFocus = sessionId ? takeDocFocus(sessionId) : null;

  if (docId === FOCUS_ONLY_DOC_ID) {
    if (parkedFocus) return { ok: true, focus: parkedFocus };
    if (!sessionId) return { ok: true, timedOut: true };
    return await waitForFocusOnly(sessionId);
  }

  if (parkedFocus) {
    const current = docRead(root, docId);
    return { ok: true, focus: parkedFocus, meta: current.ok ? current.meta : undefined };
  }

  const current = docRead(root, docId);
  if (!current.ok || !current.meta) {
    return { ok: true, gone: true, error: current.error };
  }
  if (revision && current.meta.revision !== revision) {
    return { ok: true, meta: current.meta };
  }

  const abs = isFileDocId(docId)
    ? (() => {
        const rel = fileDocPath(docId);
        const confined = rel === null ? null : confineDocPath(root, rel);
        return confined && confined.ok ? confined.abs : null;
      })()
    : null;

  const entry = ensureWatch(docId, abs, current.meta.revision);

  const unsubscribers: Array<() => void> = [];

  const changed = await new Promise<DocWatchResult>((resolveWaiter) => {
    const waiter: Waiter = {
      resolve: resolveWaiter,
      timer: setTimeout(() => {
        entry.waiters.delete(waiter);
        closeIfIdle(docId);
        resolveWaiter({ ok: true, timedOut: true });
      }, DOC_WATCH_HOLD_MS),
    };
    entry.waiters.add(waiter);
    if (sessionId) {
      unsubscribers.push(onDocFocus(sessionId, () => {
        if (!entry.waiters.delete(waiter)) return;
        clearTimeout(waiter.timer);
        closeIfIdle(docId);
        resolveWaiter({ ok: true });
      }));
    }
  });

  for (const unsubscribe of unsubscribers) unsubscribe();

  if (changed.timedOut) return changed;

  const focus = sessionId ? takeDocFocus(sessionId) : null;
  const next = docRead(root, docId);
  if (!next.ok || !next.meta) {
    return focus ? { ok: true, focus, gone: true } : { ok: true, gone: true, error: next.error };
  }
  return focus ? { ok: true, meta: next.meta, focus } : { ok: true, meta: next.meta };
}

export function closeAllDocWatches(): void {
  for (const [docId, entry] of watches) {
    if (entry.debounce) clearTimeout(entry.debounce);
    for (const waiter of entry.waiters) {
      clearTimeout(waiter.timer);
      waiter.resolve({ ok: true, timedOut: true });
    }
    entry.waiters.clear();
    try {
      entry.watcher?.close();
    } catch {
    }
    watches.delete(docId);
  }
}
