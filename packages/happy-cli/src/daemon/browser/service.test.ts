import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { mkdtempSync, rmSync, existsSync, writeFileSync, readFileSync, statSync, mkdirSync, chmodSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer, type Server } from 'node:http';
import {
    BROWSER_URL_MAX_CHARS,
    BROWSER_TYPE_MAX_CHARS,
    BROWSER_VIEWPORT_MIN,
    type BrowserTabState,
} from '@slopus/happy-wire';
import { BrowserService, resolveNavigationTarget } from './service';

const PAGE_HTML = '<html><head><title>SageTest</title></head><body><h1>Hello</h1><input aria-label="Name field"><button>Go</button></body></html>';

let dataDir: string;
let service: BrowserService;
let published: BrowserTabState[][] = [];
let pageServer: Server;
let PAGE_URL = '';

beforeAll(async () => {
    dataDir = mkdtempSync(join(tmpdir(), 'sage-browser-test-'));
    service = new BrowserService(dataDir, (browsers) => { published.push(browsers); });
    pageServer = createServer((_req, res) => {
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(PAGE_HTML);
    });
    await new Promise<void>((resolve) => pageServer.listen(0, '127.0.0.1', resolve));
    const address = pageServer.address();
    PAGE_URL = `http://127.0.0.1:${typeof address === 'object' && address ? address.port : 0}/`;
});

afterAll(async () => {
    await service.shutdown();
    await new Promise<void>((resolve) => pageServer.close(() => resolve()));
    rmSync(dataDir, { recursive: true, force: true });
});

describe('BrowserService', () => {
    it('lazily creates a context per tab and serves ops against it', async () => {
        const result = await service.dispatch('tab-1', { op: 'navigate', url: PAGE_URL });
        expect(result.ok).toBe(true);
        expect(result.state?.title).toBe('SageTest');
        expect(result.snapshot).toContain('[ref=');
        expect(result.snapshot).toContain('Name field');
    }, 60_000);

    it('shares a login across tabs: a session saved in one context reaches another', async () => {
        await service.dispatch('tab-1', { op: 'navigate', url: PAGE_URL });
        const set = await service.dispatch('tab-1', { op: 'evaluate', fn: '() => { localStorage.setItem("secret", "shared-login"); return true; }' });
        expect(set.ok).toBe(true);

        await service.closeTabBrowser('tab-1');

        await service.dispatch('tab-2', { op: 'navigate', url: PAGE_URL });
        const read = await service.dispatch('tab-2', { op: 'evaluate', fn: '() => localStorage.getItem("secret")' });
        expect(read.ok).toBe(true);
        expect(read.value).toBe('"shared-login"');
    }, 90_000);

    it('persists storageState across a context close and restores it on reopen', async () => {
        await service.dispatch('tab-persist', { op: 'navigate', url: PAGE_URL });
        const set = await service.dispatch('tab-persist', {
            op: 'evaluate',
            fn: '() => { localStorage.setItem("sticky", "survives"); return true; }',
        });
        expect(set.ok).toBe(true);

        await service.closeTabBrowser('tab-persist');
        expect(existsSync(join(dataDir, 'storage-state.json'))).toBe(true);

        await service.dispatch('tab-persist', { op: 'navigate', url: PAGE_URL });
        const read = await service.dispatch('tab-persist', { op: 'evaluate', fn: '() => localStorage.getItem("sticky")' });
        expect(read.ok).toBe(true);
        expect(read.value).toBe('"survives"');
    }, 90_000);

    it('does not let one context\'s flush erase another context\'s login', async () => {
        await service.dispatch('tab-merge-a', { op: 'navigate', url: PAGE_URL });
        await service.dispatch('tab-merge-a', { op: 'evaluate', fn: '() => { localStorage.setItem("from_a", "A"); return true; }' });

        await service.dispatch('tab-merge-b', { op: 'navigate', url: PAGE_URL });
        await service.dispatch('tab-merge-b', { op: 'evaluate', fn: '() => { localStorage.setItem("from_b", "B"); return true; }' });

        await service.closeTabBrowser('tab-merge-a');
        await service.closeTabBrowser('tab-merge-b');

        const jar = JSON.parse(readFileSync(join(dataDir, 'storage-state.json'), 'utf8'));
        const keys = (jar.origins ?? []).flatMap((o: any) => (o.localStorage ?? []).map((e: any) => e.name));
        expect(keys).toContain('from_a');
        expect(keys).toContain('from_b');
    }, 120_000);

    it('scopes sessions to their bound tab; unbound sessions get an isolated synthetic tab', async () => {
        const bound = service.setBindings([
            { sessionId: 'session-A', tabId: 'tab-1' },
            { sessionId: 'session-B', tabId: 'tab-2' },
        ]);
        expect(bound.ok).toBe(true);

        expect(service.tabForSession('session-A')).toBe('tab-1');
        expect(service.tabForSession('session-B')).toBe('tab-2');

        await service.dispatch('tab-2', { op: 'navigate', url: PAGE_URL });
        await service.dispatchForSession('session-B', {
            op: 'evaluate',
            fn: '() => { window.__seat = "B"; return true; }',
        });
        const seat = await service.dispatch('tab-2', { op: 'evaluate', fn: '() => window.__seat' });
        expect(seat.value).toBe('"B"');
        await service.dispatch('tab-1', { op: 'navigate', url: PAGE_URL });
        const other = await service.dispatch('tab-1', { op: 'evaluate', fn: '() => window.__seat ?? null' });
        expect(other.value).toBe('null');

        expect(service.tabForSession('session-unbound')).toBe('session:session-unbound');
    }, 60_000);

    it('rejects malformed bindings without clobbering the existing map', () => {
        const before = service.tabForSession('session-A');
        const bad = service.setBindings([{ sessionId: 'x', tabId: '../escape' }]);
        expect(bad.ok).toBe(false);
        expect(service.tabForSession('session-A')).toBe(before);
    });

    it('persists bindings across a service restart', async () => {
        const second = new BrowserService(dataDir, () => { });
        expect(second.tabForSession('session-A')).toBe('tab-1');
        await second.shutdown();
    });

    it('validates op inputs: oversized url/text and bad tab ids fail cleanly', async () => {
        const longUrl = await service.dispatch('tab-1', { op: 'navigate', url: 'https://x.com/' + 'a'.repeat(BROWSER_URL_MAX_CHARS) });
        expect(longUrl.ok).toBe(false);
        expect(longUrl.error).toContain('url exceeds');

        const longType = await service.dispatch('tab-1', { op: 'type', ref: 'e1', text: 'a'.repeat(BROWSER_TYPE_MAX_CHARS + 1) });
        expect(longType.ok).toBe(false);
        expect(longType.error).toContain('text exceeds');

        const badTab = await service.dispatch('../../etc', { op: 'snapshot' });
        expect(badTab.ok).toBe(false);
        expect(badTab.error).toContain('invalid tab id');

        const badRef = await service.dispatch('tab-1', { op: 'click', ref: 'e99999' });
        expect(badRef.ok).toBe(false);
        expect(typeof badRef.error).toBe('string');
    }, 60_000);

    it('acts on snapshot refs: type into the ref\'d input and read it back', async () => {
        const nav = await service.dispatch('tab-1', { op: 'navigate', url: PAGE_URL });
        expect(nav.ok).toBe(true);
        const refMatch = nav.snapshot!.match(/textbox "Name field".*?\[ref=([a-z0-9]+)\]/);
        expect(refMatch).toBeTruthy();

        const typed = await service.dispatch('tab-1', { op: 'type', ref: refMatch![1], text: 'the user' });
        expect(typed.ok).toBe(true);

        const value = await service.dispatch('tab-1', { op: 'evaluate', fn: '() => document.querySelector("input").value' });
        expect(value.value).toBe('"the user"');
    }, 60_000);

    it('types one character per keystroke from the pane, not two', async () => {
        await service.dispatch('tab-typing', { op: 'navigate', url: PAGE_URL });
        await service.dispatch('tab-typing', { op: 'evaluate', fn: '() => { document.querySelector("input").focus(); return true; }' });

        for (const ch of ['h', 'i']) {
            await service.dispatchInput('tab-typing', { kind: 'key', type: 'keyDown', key: ch, modifiers: 0 } as any);
            await service.dispatchInput('tab-typing', { kind: 'key', type: 'keyUp', key: ch, modifiers: 0 } as any);
        }

        const value = await service.dispatch('tab-typing', { op: 'evaluate', fn: '() => document.querySelector("input").value' });
        expect(value.value).toBe('"hi"');
    }, 60_000);

    it('double-types if a char is sent alongside a printable keyDown', async () => {
        await service.dispatch('tab-doubled', { op: 'navigate', url: PAGE_URL });
        await service.dispatch('tab-doubled', { op: 'evaluate', fn: '() => { document.querySelector("input").focus(); return true; }' });

        await service.dispatchInput('tab-doubled', { kind: 'key', type: 'keyDown', key: 'x', modifiers: 0 } as any);
        await service.dispatchInput('tab-doubled', { kind: 'key', type: 'char', text: 'x' } as any);
        await service.dispatchInput('tab-doubled', { kind: 'key', type: 'keyUp', key: 'x', modifiers: 0 } as any);

        const value = await service.dispatch('tab-doubled', { op: 'evaluate', fn: '() => document.querySelector("input").value' });
        expect(value.value).toBe('"xx"');
    }, 60_000);

    it('still inserts text sent as an explicit char event', async () => {
        await service.dispatch('tab-char', { op: 'navigate', url: PAGE_URL });
        await service.dispatch('tab-char', { op: 'evaluate', fn: '() => { document.querySelector("input").focus(); return true; }' });

        await service.dispatchInput('tab-char', { kind: 'key', type: 'char', text: '日本' } as any);

        const value = await service.dispatch('tab-char', { op: 'evaluate', fn: '() => document.querySelector("input").value' });
        expect(value.value).toBe('"日本"');
    }, 60_000);

    it('starts the screencast only while a viewer is attached, stops when the last detaches', async () => {
        await service.dispatch('tab-1', { op: 'navigate', url: PAGE_URL });
        expect(service.isScreencasting('tab-1')).toBe(false);

        const frames: number[] = [];
        const detach = await service.attachViewer('tab-1', (frame) => {
            frames.push(frame.data.length);
            expect(frame.width).toBeGreaterThan(0);
            expect(frame.height).toBeGreaterThan(0);
        }, () => { });
        expect(service.isScreencasting('tab-1')).toBe(true);

        for (let i = 0; i < 5 && frames.length === 0; i++) {
            await service.dispatch('tab-1', { op: 'evaluate', fn: `() => { document.body.style.background = '#${i}${i}${i}'; return true; }` });
            await new Promise((r) => setTimeout(r, 300));
        }
        expect(frames.length).toBeGreaterThan(0);

        detach();
        expect(service.isScreencasting('tab-1')).toBe(false);
    }, 60_000);

    it('seeds from seed-storage-state.json only until a real login exists', async () => {
        const origin = PAGE_URL.replace(/\/$/, '');
        const seedPath = join(dataDir, 'seed-storage-state.json');
        const sharedPath = join(dataDir, 'storage-state.json');
        const savedJar = existsSync(sharedPath) ? readFileSync(sharedPath, 'utf8') : null;

        writeFileSync(seedPath, JSON.stringify({
            cookies: [],
            origins: [{ origin, localStorage: [{ name: 'seeded', value: 'from-seed' }] }],
        }));

        rmSync(sharedPath, { force: true });
        await service.dispatch('tab-seeded', { op: 'navigate', url: PAGE_URL });
        const seeded = await service.dispatch('tab-seeded', { op: 'evaluate', fn: '() => localStorage.getItem("seeded")' });
        expect(seeded.value).toBe('"from-seed"');

        rmSync(seedPath, { force: true });
        if (savedJar !== null) writeFileSync(sharedPath, savedJar, { mode: 0o600 });
    }, 60_000);

    it('refuses non-web schemes, so navigate+snapshot is not a file-read primitive', async () => {
        const secret = join(dataDir, 'not-for-the-agent.txt');
        writeFileSync(secret, 'SUPER-SECRET-MARKER');

        for (const url of [
            `file://${secret}`,
            'file:///etc/passwd',
            'chrome://version',
            'devtools://devtools/bundled/inspector.html',
            'view-source:https://example.com',
            'javascript:alert(1)',
            'data:text/html,<h1>x</h1>',
        ]) {
            const blocked = await service.dispatch('tab-scheme', { op: 'navigate', url });
            expect(blocked.ok, `${url} should be refused`).toBe(false);
            expect(blocked.error).toContain('http');
        }

        const snapshot = await service.dispatch('tab-scheme', { op: 'snapshot' });
        expect(snapshot.snapshot ?? '').not.toContain('SUPER-SECRET-MARKER');

        const allowed = await service.dispatch('tab-scheme', { op: 'navigate', url: PAGE_URL });
        expect(allowed.ok).toBe(true);
        const bare = await service.dispatch('tab-scheme', { op: 'navigate', url: PAGE_URL.replace('http://', '') });
        expect(typeof bare.ok).toBe('boolean');
        expect(bare.error ?? '').not.toContain('only http');
    }, 90_000);

    it('tightens permissions on profiles written before the owner-only change', async () => {
        const legacyDir = join(dataDir, 'tab-legacy');
        mkdirSync(legacyDir, { recursive: true, mode: 0o755 });
        const legacyState = join(legacyDir, 'storage-state.json');
        writeFileSync(legacyState, JSON.stringify({ cookies: [], origins: [] }), { mode: 0o644 });
        chmodSync(legacyState, 0o644);
        chmodSync(legacyDir, 0o755);

        const repaired = new BrowserService(dataDir, () => { });
        expect(statSync(legacyState).mode & 0o777).toBe(0o600);
        expect(statSync(legacyDir).mode & 0o777).toBe(0o700);
        await repaired.shutdown();
    });

    it('writes saved logins owner-only', async () => {
        await service.dispatch('tab-perms', { op: 'navigate', url: PAGE_URL });
        await service.closeTabBrowser('tab-perms');

        const statePath = join(dataDir, 'storage-state.json');
        expect(existsSync(statePath)).toBe(true);
        expect(statSync(statePath).mode & 0o777).toBe(0o600);
    }, 60_000);

    it('resizes the page viewport to the pane and clamps absurd requests', async () => {
        await service.dispatch('tab-1', { op: 'navigate', url: PAGE_URL });
        const resized = await service.dispatch('tab-1', { op: 'resize', width: 900, height: 640 });
        expect(resized.ok).toBe(true);
        const size = await service.dispatch('tab-1', { op: 'evaluate', fn: '() => [window.innerWidth, window.innerHeight].join("x")' });
        expect(size.value).toBe('"900x640"');

        await service.dispatch('tab-1', { op: 'resize', width: 10, height: 10 });
        const clamped = await service.dispatch('tab-1', { op: 'evaluate', fn: '() => [window.innerWidth, window.innerHeight].join("x")' });
        expect(clamped.value).toBe(JSON.stringify(`${BROWSER_VIEWPORT_MIN.width}x${BROWSER_VIEWPORT_MIN.height}`));
    }, 60_000);

    it('lets the first viewer own viewport resize while later viewers scale locally', async () => {
        await service.dispatch('tab-viewers', { op: 'navigate', url: PAGE_URL });
        const primary = () => { };
        const secondary = () => { };
        const detachPrimary = await service.attachViewer('tab-viewers', primary, () => { });
        const detachSecondary = await service.attachViewer('tab-viewers', secondary, () => { });

        await service.dispatchForViewer('tab-viewers', primary, { op: 'resize', width: 900, height: 640 });
        await service.dispatchForViewer('tab-viewers', secondary, { op: 'resize', width: 1200, height: 700 });
        let size = await service.dispatch('tab-viewers', { op: 'evaluate', fn: '() => [window.innerWidth, window.innerHeight].join("x")' });
        expect(size.value).toBe('"900x640"');

        detachPrimary();
        await service.dispatchForViewer('tab-viewers', secondary, { op: 'resize', width: 1200, height: 700 });
        size = await service.dispatch('tab-viewers', { op: 'evaluate', fn: '() => [window.innerWidth, window.innerHeight].join("x")' });
        expect(size.value).toBe('"1200x700"');
        detachSecondary();
    }, 60_000);

    it('applies two-pixel viewport changes exactly so edge text never rescales', async () => {
        await service.dispatch('tab-threshold', { op: 'navigate', url: PAGE_URL });
        await service.dispatch('tab-threshold', { op: 'resize', width: 900, height: 640 });
        await service.dispatch('tab-threshold', { op: 'resize', width: 902, height: 638 });
        const size = await service.dispatch('tab-threshold', { op: 'evaluate', fn: '() => [window.innerWidth, window.innerHeight].join("x")' });
        expect(size.value).toBe('"902x638"');
    }, 60_000);

    it('keeps the tab viewport across a page replacement', async () => {
        await service.dispatch('tab-replace', { op: 'navigate', url: PAGE_URL });
        await service.dispatch('tab-replace', { op: 'resize', width: 820, height: 610 });

        const closed = await service.dispatch('tab-replace', {
            op: 'evaluate',
            fn: '() => { window.close(); return true; }',
        });
        expect(closed.ok).toBe(true);
        await new Promise((resolve) => setTimeout(resolve, 1500));

        await service.dispatch('tab-replace', { op: 'navigate', url: PAGE_URL });
        const size = await service.dispatch('tab-replace', {
            op: 'evaluate',
            fn: '() => [window.innerWidth, window.innerHeight].join("x")',
        });
        expect(size.value).toBe('"820x610"');
    }, 90_000);

    it('publishes a browsers facet whose entries carry tabId + running', async () => {
        published = [];
        await service.dispatch('tab-1', { op: 'status' });
        const snapshot = service.snapshot();
        const entry = snapshot.find((b) => b.tabId === 'tab-1');
        expect(entry).toBeTruthy();
        expect(entry!.running).toBe(true);
    }, 60_000);

    it('bumps summonSeq on browser_open AND publishes it', async () => {
        const tabId = 'tab-summon';
        expect(service.setBindings([{ sessionId: 'session-summon', tabId }]).ok).toBe(true);

        await service.dispatch(tabId, { op: 'status' });
        const before = service.snapshot().find((b) => b.tabId === tabId)?.summonSeq ?? 0;

        published = [];
        const opened = await service.dispatchForSession('session-summon', { op: 'open' });
        expect(opened.ok).toBe(true);

        const after = service.snapshot().find((b) => b.tabId === tabId)?.summonSeq ?? 0;
        expect(after).toBe(before + 1);

        const carried = published.some((batch) =>
            batch.some((entry) => entry.tabId === tabId && entry.summonSeq === after));
        expect(carried).toBe(true);
    }, 60_000);
});

describe('resolveNavigationTarget', () => {
    it('sends a bare word to search, NOT to https://<word>', () => {
        const target = resolveNavigationTarget('google');
        expect(target.searched).toBe(true);
        expect(target.url).toContain(encodeURIComponent('google'));
        expect(target.url).not.toBe('https://google');
    });

    it('sends a multi-word query to search', () => {
        const target = resolveNavigationTarget('hacker news front page');
        expect(target.searched).toBe(true);
        expect(target.url).toContain(encodeURIComponent('hacker news front page'));
    });

    it('lets the caller choose the engine (the pane sends the user setting)', () => {
        const target = resolveNavigationTarget('kettle', 'https://duckduckgo.com/?q=');
        expect(target).toEqual({ url: 'https://duckduckgo.com/?q=kettle', searched: true });
    });

    it('ignores a bogus engine rather than navigating somewhere absurd', () => {
        const target = resolveNavigationTarget('kettle', 'javascript:alert(1)//');
        expect(target.url.startsWith('https://www.google.com/search?q=')).toBe(true);
    });

    it('treats a dotted host as a host', () => {
        expect(resolveNavigationTarget('google.com')).toEqual({ url: 'https://google.com', searched: false });
        expect(resolveNavigationTarget('news.ycombinator.com/news'))
            .toEqual({ url: 'https://news.ycombinator.com/news', searched: false });
    });

    it('honours an explicit scheme as typed', () => {
        expect(resolveNavigationTarget('http://example.com')).toEqual({ url: 'http://example.com', searched: false });
        expect(resolveNavigationTarget('https://example.com/a?b=c'))
            .toEqual({ url: 'https://example.com/a?b=c', searched: false });
    });

    it('handles localhost, which the scheme regex would otherwise eat', () => {
        expect(resolveNavigationTarget('localhost:3000')).toEqual({ url: 'http://localhost:3000', searched: false });
        expect(resolveNavigationTarget('localhost')).toEqual({ url: 'http://localhost', searched: false });
    });

    it('treats a bare IP as a host', () => {
        expect(resolveNavigationTarget('127.0.0.1:8080'))
            .toEqual({ url: 'https://127.0.0.1:8080', searched: false });
    });

    it('does not mistake version-ish or decimal text for a host', () => {
        expect(resolveNavigationTarget('v2.3').searched).toBe(true);
        expect(resolveNavigationTarget('1.5').searched).toBe(true);
    });

    it('leaves a blank entry on about:blank rather than searching for nothing', () => {
        expect(resolveNavigationTarget('   ')).toEqual({ url: 'about:blank', searched: false });
    });

    it('still refuses a dangerous scheme downstream (the allowlist is unchanged)', () => {
        expect(resolveNavigationTarget('file:///etc/passwd'))
            .toEqual({ url: 'file:///etc/passwd', searched: false });
    });
});

describe('navigate uses the omnibox rule end-to-end', () => {
    it('a bare word reaches a search results page, not a DNS error', async () => {
        const result = await service.dispatch('tab-omnibox', { op: 'navigate', url: 'sagecontrol test query' });
        expect(result.ok).toBe(true);
        expect(result.state?.url ?? '').not.toContain('chrome-error');
    }, 60_000);

    it('a search from a COLD profile stays on the default engine', async () => {
        const result = await service.dispatch('tab-cold-search', { op: 'navigate', url: 'best coffee miami' });
        expect(result.ok).toBe(true);
        const url = result.state?.url ?? '';
        expect(url).toContain('google.');
        expect(url).not.toContain('duckduckgo');
        expect(url).not.toContain('chrome-error');
    }, 90_000);

    it('does not swap the chosen search engine behind the user', async () => {
        const result = await service.dispatch('tab-challenge', {
            op: 'navigate', url: 'best coffee miami', searchUrl: 'https://www.google.com/search?q=',
        });
        expect(result.ok).toBe(true);
        const url = result.state?.url ?? '';
        expect(url).toContain('google.');
        expect(url).not.toContain('duckduckgo');
    }, 90_000);

    it('does NOT swap a site the user asked for by name, even a challenging one', async () => {
        const result = await service.dispatch('tab-challenge', {
            op: 'navigate', url: 'https://www.google.com/sorry/index',
        });
        expect(result.ok).toBe(true);
        expect(result.state?.url ?? '').toContain('google.com');
        expect(result.state?.url ?? '').not.toContain('duckduckgo');
    }, 60_000);

    it('a dangerous scheme is still refused', async () => {
        const result = await service.dispatch('tab-omnibox', { op: 'navigate', url: 'file:///etc/passwd' });
        expect(result.ok).toBe(false);
        expect(result.error).toContain('http');
    });
});

describe('the engine opens no window, and does not announce itself headless', () => {
    it('runs headless unless SAGE_BROWSER_HEADFUL asks otherwise', async () => {
        expect(process.env.SAGE_BROWSER_HEADFUL).not.toBe('1');
        const result = await service.dispatch('tab-headless', { op: 'navigate', url: PAGE_URL });
        expect(result.ok).toBe(true);
    }, 60_000);

    it('reports a normal Chrome user agent (no "Headless" tell)', async () => {
        await service.dispatch('tab-headless', { op: 'navigate', url: PAGE_URL });
        const probe = await service.dispatch('tab-headless', { op: 'evaluate', fn: '() => navigator.userAgent' });
        expect(probe.ok).toBe(true);
        expect(probe.value ?? '').toContain('Chrome/');
        expect(probe.value ?? '').not.toContain('Headless');
    }, 60_000);
});

describe('frames are streamed at Retina density', () => {
    function jpegDims(buf: Buffer): { w: number; h: number } | null {
        let i = 2;
        while (i < buf.length) {
            if (buf[i] !== 0xFF) { i++; continue; }
            const marker = buf[i + 1]!;
            if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC) {
                return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
            }
            i += 2 + buf.readUInt16BE(i + 2);
        }
        return null;
    }

    it('the page still lays out at the pane size (density must not change layout)', async () => {
        await service.dispatch('tab-dpr', { op: 'navigate', url: PAGE_URL });
        await service.dispatch('tab-dpr', { op: 'resize', width: 800, height: 600 });
        const inner = await service.dispatch('tab-dpr', { op: 'evaluate', fn: '() => window.innerWidth' });
        expect(inner.value).toBe('800');
    }, 60_000);

    it('the page sees a Retina display, so sites serve @2x assets', async () => {
        const dpr = await service.dispatch('tab-dpr', { op: 'evaluate', fn: '() => window.devicePixelRatio' });
        expect(Number(dpr.value)).toBe(2);
    }, 60_000);

    it('the JPEG really carries 2x the pixels — not a 1x image upscaled', async () => {
        await service.dispatch('tab-dpr', { op: 'resize', width: 800, height: 600 });
        let frame: Buffer | null = null;
        const detach = await service.attachViewer('tab-dpr', (f) => { frame = f.data; }, () => { });
        for (let i = 0; i < 20 && !frame; i++) {
            await service.dispatch('tab-dpr', { op: 'evaluate', fn: '() => window.scrollBy(0, 10)' });
            await new Promise((r) => setTimeout(r, 300));
        }
        detach();
        expect(frame).not.toBeNull();
        const dims = jpegDims(frame!);
        expect(dims).not.toBeNull();
        expect(dims!.w).toBe(800 * 2);
        expect(dims!.h).toBe(600 * 2);
    }, 90_000);
});
