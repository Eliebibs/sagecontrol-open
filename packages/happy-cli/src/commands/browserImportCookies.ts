import { createDecipheriv, createHash, pbkdf2Sync } from 'node:crypto';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { homedir, platform, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { execFileSync } from 'node:child_process';

import { configuration } from '@/configuration';
import { withCookieJarLock } from '@/daemon/browser/cookie-jar-lock';

type BrowserKind = 'chrome' | 'brave' | 'edge' | 'chromium' | 'arc' | 'vivaldi' | 'firefox';

type SameSite = 'Strict' | 'Lax' | 'None';

interface PlaywrightCookie {
  name: string;
  value: string;
  domain: string;
  path: string;
  expires: number;
  httpOnly: boolean;
  secure: boolean;
  sameSite: SameSite;
}

interface StorageState {
  cookies: PlaywrightCookie[];
  origins: unknown[];
}

interface BrowserDefinition {
  kind: BrowserKind;
  label: string;
  root: string;
  safeStorageService?: string;
  engine: 'chromium' | 'firefox';
}

interface BrowserProfile {
  browser: BrowserDefinition;
  id: string;
  label: string;
  cookieDatabase: string;
}

interface ImportOptions {
  apply: boolean;
  browser?: BrowserKind;
  happyHomeDir: string;
  list: boolean;
  profile?: string;
  json: boolean;
}

interface ChromiumCookieRow {
  host_key: string;
  top_frame_site_key: string;
  name: string;
  value: string;
  encrypted_hex: string;
  path: string;
  expires_utc: number;
  is_secure: number;
  is_httponly: number;
  is_persistent: number;
  samesite: number;
}

interface FirefoxCookieRow {
  host: string;
  name: string;
  value: string;
  path: string;
  expiry: number;
  isSecure: number;
  isHttpOnly: number;
  sameSite: number;
  originAttributes: string;
}

const CHROME_EPOCH_OFFSET_SECONDS = 11_644_473_600;
const SAFE_STORAGE_SALT = 'saltysalt';
const SAFE_STORAGE_ITERATIONS = 1003;
const AES_BLOCK_BYTES = 16;
const SQLITE_MAX_BUFFER_BYTES = 64 * 1024 * 1024;

function browserDefinitions(): BrowserDefinition[] {
  const applicationSupport = join(homedir(), 'Library', 'Application Support');
  return [
    { kind: 'chrome', label: 'Google Chrome', root: join(applicationSupport, 'Google', 'Chrome'), safeStorageService: 'Chrome Safe Storage', engine: 'chromium' },
    { kind: 'brave', label: 'Brave', root: join(applicationSupport, 'BraveSoftware', 'Brave-Browser'), safeStorageService: 'Brave Safe Storage', engine: 'chromium' },
    { kind: 'edge', label: 'Microsoft Edge', root: join(applicationSupport, 'Microsoft Edge'), safeStorageService: 'Microsoft Edge Safe Storage', engine: 'chromium' },
    { kind: 'chromium', label: 'Chromium', root: join(applicationSupport, 'Chromium'), safeStorageService: 'Chromium Safe Storage', engine: 'chromium' },
    { kind: 'arc', label: 'Arc', root: join(applicationSupport, 'Arc', 'User Data'), safeStorageService: 'Arc Safe Storage', engine: 'chromium' },
    { kind: 'vivaldi', label: 'Vivaldi', root: join(applicationSupport, 'Vivaldi'), safeStorageService: 'Vivaldi Safe Storage', engine: 'chromium' },
    { kind: 'firefox', label: 'Firefox', root: join(applicationSupport, 'Firefox', 'Profiles'), engine: 'firefox' },
  ];
}

function findChromiumCookieDatabase(profileDirectory: string): string | null {
  const candidates = [join(profileDirectory, 'Network', 'Cookies'), join(profileDirectory, 'Cookies')];
  return candidates.find(existsSync) ?? null;
}

export function discoverBrowserProfiles(): BrowserProfile[] {
  if (platform() !== 'darwin') {
    throw new Error('Browser cookie import currently supports macOS only.');
  }

  const profiles: BrowserProfile[] = [];
  for (const browser of browserDefinitions()) {
    if (!existsSync(browser.root)) continue;
    if (browser.engine === 'firefox') {
      for (const entry of readdirSync(browser.root, { withFileTypes: true })) {
        if (!entry.isDirectory()) continue;
        const cookieDatabase = join(browser.root, entry.name, 'cookies.sqlite');
        if (existsSync(cookieDatabase)) {
          profiles.push({ browser, id: entry.name, label: entry.name, cookieDatabase });
        }
      }
      continue;
    }

    for (const entry of readdirSync(browser.root, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const cookieDatabase = findChromiumCookieDatabase(join(browser.root, entry.name));
      if (cookieDatabase) {
        profiles.push({ browser, id: entry.name, label: chromiumProfileLabel(browser.root, entry.name), cookieDatabase });
      }
    }
  }
  return profiles;
}

function chromiumProfileLabel(browserRoot: string, profileId: string): string {
  const localStatePath = join(browserRoot, 'Local State');
  try {
    const localState = JSON.parse(readFileSync(localStatePath, 'utf8')) as {
      profile?: { info_cache?: Record<string, { name?: string }> };
    };
    return localState.profile?.info_cache?.[profileId]?.name || profileId;
  } catch {
    return profileId;
  }
}

function sqliteSnapshot(databasePath: string): { path: string; cleanup: () => void } {
  const snapshotDirectory = mkdtempSync(join(tmpdir(), 'sage-browser-cookie-import-'));
  const snapshotPath = join(snapshotDirectory, 'cookies.sqlite');
  try {
    execFileSync('sqlite3', ['-readonly', databasePath, `.backup ${snapshotPath}`], {
      maxBuffer: SQLITE_MAX_BUFFER_BYTES,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
  } catch (error) {
    rmSync(snapshotDirectory, { recursive: true, force: true });
    throw new Error(`Could not snapshot ${basename(databasePath)}. Ensure sqlite3 is installed and the browser profile is readable.`, { cause: error });
  }
  return {
    path: snapshotPath,
    cleanup: () => rmSync(snapshotDirectory, { recursive: true, force: true }),
  };
}

function sqliteJson<T>(databasePath: string, query: string): T[] {
  const output = execFileSync('sqlite3', ['-json', '-readonly', databasePath, query], {
    encoding: 'utf8',
    maxBuffer: SQLITE_MAX_BUFFER_BYTES,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return output.trim() ? JSON.parse(output) as T[] : [];
}

function safeStoragePassword(service: string): string {
  try {
    return execFileSync('/usr/bin/security', ['find-generic-password', '-w', '-s', service], {
      encoding: 'utf8',
      maxBuffer: 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    }).trim();
  } catch (error) {
    throw new Error(`macOS did not grant access to “${service}”. Approve the Keychain prompt and try again.`, { cause: error });
  }
}

export function decryptChromiumCookie(
  encryptedHex: string,
  host: string,
  password: string,
  databaseVersion: number,
): string | null {
  const encrypted = Buffer.from(encryptedHex, 'hex');
  if (encrypted.length === 0) return '';
  if (encrypted.subarray(0, 3).toString('ascii') !== 'v10') return null;

  try {
    const key = pbkdf2Sync(password, SAFE_STORAGE_SALT, SAFE_STORAGE_ITERATIONS, AES_BLOCK_BYTES, 'sha1');
    const decipher = createDecipheriv('aes-128-cbc', key, Buffer.alloc(AES_BLOCK_BYTES, 0x20));
    const plaintext = Buffer.concat([decipher.update(encrypted.subarray(3)), decipher.final()]);
    if (databaseVersion < 24) return plaintext.toString('utf8');

    const expectedHostHash = createHash('sha256').update(host).digest();
    if (!plaintext.subarray(0, expectedHostHash.length).equals(expectedHostHash)) return null;
    return plaintext.subarray(expectedHostHash.length).toString('utf8');
  } catch {
    return null;
  }
}

function chromiumExpiry(row: ChromiumCookieRow): number {
  if (!row.is_persistent || !row.expires_utc) return -1;
  return Math.max(-1, Number(row.expires_utc) / 1_000_000 - CHROME_EPOCH_OFFSET_SECONDS);
}

function chromiumSameSite(value: number): SameSite {
  if (value === 1) return 'Lax';
  if (value === 2) return 'Strict';
  return 'None';
}

function readChromiumCookies(profile: BrowserProfile): { cookies: PlaywrightCookie[]; skipped: number } {
  const snapshot = sqliteSnapshot(profile.cookieDatabase);
  try {
    const versionRows = sqliteJson<{ value: number }>(snapshot.path, "SELECT CAST(value AS INTEGER) AS value FROM meta WHERE key = 'version'");
    const databaseVersion = Number(versionRows[0]?.value ?? 0);
    const rows = sqliteJson<ChromiumCookieRow>(snapshot.path, `
      SELECT host_key, top_frame_site_key, name, value,
             hex(encrypted_value) AS encrypted_hex, path, expires_utc,
             is_secure, is_httponly, is_persistent, samesite
      FROM cookies
    `);
    const password = safeStoragePassword(profile.browser.safeStorageService!);
    const cookies: PlaywrightCookie[] = [];
    let skipped = 0;
    for (const row of rows) {
      if (row.top_frame_site_key) {
        skipped += 1;
        continue;
      }
      const value = row.value || decryptChromiumCookie(row.encrypted_hex, row.host_key, password, databaseVersion);
      if (value === null) {
        skipped += 1;
        continue;
      }
      cookies.push({
        name: row.name,
        value,
        domain: row.host_key,
        path: row.path || '/',
        expires: chromiumExpiry(row),
        httpOnly: Boolean(row.is_httponly),
        secure: Boolean(row.is_secure),
        sameSite: chromiumSameSite(row.samesite),
      });
    }
    return { cookies, skipped };
  } finally {
    snapshot.cleanup();
  }
}

function firefoxSameSite(value: number): SameSite {
  if (value === 1) return 'Lax';
  if (value === 2) return 'Strict';
  return 'None';
}

function readFirefoxCookies(profile: BrowserProfile): { cookies: PlaywrightCookie[]; skipped: number } {
  const snapshot = sqliteSnapshot(profile.cookieDatabase);
  try {
    const rows = sqliteJson<FirefoxCookieRow>(snapshot.path, `
      SELECT host, name, value, path, expiry, isSecure, isHttpOnly,
             sameSite, originAttributes
      FROM moz_cookies
    `);
    const cookies: PlaywrightCookie[] = [];
    let skipped = 0;
    for (const row of rows) {
      if (row.originAttributes) {
        skipped += 1;
        continue;
      }
      cookies.push({
        name: row.name,
        value: row.value,
        domain: row.host,
        path: row.path || '/',
        expires: row.expiry || -1,
        httpOnly: Boolean(row.isHttpOnly),
        secure: Boolean(row.isSecure),
        sameSite: firefoxSameSite(row.sameSite),
      });
    }
    return { cookies, skipped };
  } finally {
    snapshot.cleanup();
  }
}

export function cookieKey(cookie: Pick<PlaywrightCookie, 'name' | 'domain' | 'path'>): string {
  return JSON.stringify([cookie.name, cookie.domain, cookie.path]);
}

export function mergeStorageState(current: StorageState, imported: PlaywrightCookie[]): StorageState {
  const merged = new Map<string, PlaywrightCookie>();
  for (const cookie of current.cookies ?? []) merged.set(cookieKey(cookie), cookie);
  for (const cookie of imported) merged.set(cookieKey(cookie), cookie);
  return { cookies: [...merged.values()], origins: current.origins ?? [] };
}

export async function writeMergedState(targetPath: string, imported: PlaywrightCookie[]): Promise<{ backupPath: string | null; total: number }> {
  mkdirSync(dirname(targetPath), { recursive: true, mode: 0o700 });
  return withCookieJarLock(targetPath, () => writeMergedStateLocked(targetPath, imported));
}

function writeMergedStateLocked(targetPath: string, imported: PlaywrightCookie[]): { backupPath: string | null; total: number } {
  const current: StorageState = existsSync(targetPath)
    ? JSON.parse(readFileSync(targetPath, 'utf8')) as StorageState
    : { cookies: [], origins: [] };
  const merged = mergeStorageState(current, imported);
  const timestamp = new Date().toISOString().replaceAll(':', '-');
  const backupPath = existsSync(targetPath) ? `${targetPath}.backup-${timestamp}` : null;
  if (backupPath) {
    copyFileSync(targetPath, backupPath);
    chmodSync(backupPath, 0o600);
  }
  const temporaryPath = `${targetPath}.tmp-${process.pid}`;
  writeFileSync(temporaryPath, JSON.stringify(merged), { mode: 0o600 });
  chmodSync(temporaryPath, 0o600);
  renameSync(temporaryPath, targetPath);
  chmodSync(targetPath, 0o600);
  return { backupPath, total: merged.cookies.length };
}

function parseOptions(args: string[]): ImportOptions {
  const options: ImportOptions = {
    apply: false,
    happyHomeDir: configuration.happyHomeDir,
    list: false,
    json: false,
  };
  for (let index = 0; index < args.length; index += 1) {
    const arg = args[index];
    if (arg === '--apply') options.apply = true;
    else if (arg === '--list') options.list = true;
    else if (arg === '--json') options.json = true;
    else if (arg === '--browser') options.browser = args[++index] as BrowserKind;
    else if (arg === '--profile') options.profile = args[++index];
    else if (arg === '--happy-home') options.happyHomeDir = args[++index];
    else if (arg === '--help' || arg === '-h') printHelpAndExit();
    else throw new Error(`Unknown option: ${arg}`);
  }
  return options;
}

function printHelpAndExit(): never {
  console.log(`happy browser import-cookies

Cookie-only migration into sageBrowser. Saved passwords and passkeys are never read.

Usage:
  happy browser import-cookies --list
  happy browser import-cookies --browser chrome --profile Default
  happy browser import-cookies --browser chrome --profile Default --apply

Options:
  --list                 List supported local browser profiles
  --browser <kind>       chrome, brave, edge, chromium, arc, vivaldi, firefox
  --profile <id|label>   Profile directory id or displayed profile name
  --apply                Back up and merge; omission is a read-only preview
  --happy-home <path>    Override HAPPY_HOME_DIR
  --json                 Emit a counts-only result for the authenticated app
`);
  process.exit(0);
}

function selectProfile(profiles: BrowserProfile[], options: ImportOptions): BrowserProfile {
  const candidates = profiles.filter((profile) => !options.browser || profile.browser.kind === options.browser);
  if (!options.browser || !options.profile) {
    throw new Error('Choose a browser and profile. Run with --list to see available profiles.');
  }
  const selected = candidates.find((profile) => profile.id === options.profile)
    ?? candidates.find((profile) => profile.label === options.profile);
  if (!selected) throw new Error(`Profile not found: ${options.browser}/${options.profile}. Run with --list.`);
  return selected;
}

export async function handleBrowserCommand(args: string[]): Promise<void> {
  if (args[0] !== 'import-cookies') {
    throw new Error('Usage: happy browser import-cookies --list');
  }
  const options = parseOptions(args.slice(1));
  const profiles = discoverBrowserProfiles();
  if (options.list) {
    if (profiles.length === 0) console.log('No supported browser profiles found.');
    for (const profile of profiles) {
      console.log(`${profile.browser.kind}\t${profile.id}\t${profile.label}`);
    }
    return;
  }

  const profile = selectProfile(profiles, options);
  const result = profile.browser.engine === 'chromium'
    ? readChromiumCookies(profile)
    : readFirefoxCookies(profile);
  if (!options.json) {
    console.log(`Source: ${profile.browser.label} — ${profile.label} (${profile.id})`);
    console.log(`Importable cookies: ${result.cookies.length}`);
    console.log(`Skipped partitioned, container, or unreadable cookies: ${result.skipped}`);
  }
  if (!options.apply) {
    if (options.json) console.log(`SAGE_BROWSER_IMPORT_SUMMARY=${JSON.stringify({ importable: result.cookies.length, skipped: result.skipped })}`);
    else console.log('Preview only. Re-run with --apply to back up and merge into sageBrowser.');
    return;
  }

  const targetPath = join(options.happyHomeDir, 'browser', 'storage-state.json');
  const written = await writeMergedState(targetPath, result.cookies);
  if (options.json) {
    console.log(`SAGE_BROWSER_IMPORT_SUMMARY=${JSON.stringify({ importable: result.cookies.length, skipped: result.skipped, total: written.total })}`);
    return;
  }
  console.log(`Merged cookie jar: ${targetPath}`);
  console.log(`Total cookies after merge: ${written.total}`);
  if (written.backupPath) console.log(`Backup: ${written.backupPath}`);
  console.log('Imported sessions are shared with every SageBrowser tab and agent on this machine.');
  console.log('Open panes refresh imported cookies automatically before the next browser action. Reload the page to use the new session.');
}
