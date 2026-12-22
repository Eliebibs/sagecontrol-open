import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import type { BrowserContext } from 'playwright-core';
import { mergeStorageState, type StorageState } from './service-utils';
import { withCookieJarLock } from './cookie-jar-lock';

type Cookie = Awaited<ReturnType<BrowserContext['cookies']>>[number];
type ContextState = Awaited<ReturnType<BrowserContext['storageState']>>;
interface ContextBaseline {
    observed: Map<string, Cookie>;
    disk: Map<string, Cookie>;
    chain: Promise<unknown>;
}

function cookieKey(cookie: Pick<Cookie, 'name' | 'domain' | 'path' | 'partitionKey'>): string {
    return JSON.stringify([cookie.name, cookie.domain, cookie.path, cookie.partitionKey ?? null]);
}

function cookieMap(cookies: Cookie[]): Map<string, Cookie> {
    return new Map(cookies.map((cookie) => [cookieKey(cookie), cookie]));
}

function sameCookie(left: Cookie | undefined, right: Cookie | undefined): boolean {
    if (!left || !right) return left === right;
    return left.value === right.value && left.expires === right.expires
        && left.httpOnly === right.httpOnly && left.secure === right.secure
        && left.sameSite === right.sameSite && left.partitionKey === right.partitionKey;
}

export class SharedCookieJar {
    private contexts = new WeakMap<BrowserContext, ContextBaseline>();
    private cachedRevision: string | null = null;
    private cachedState: ContextState = { cookies: [], origins: [] };

    constructor(private readonly path: string) { }

    read(): ContextState {
        if (!existsSync(this.path)) return { cookies: [], origins: [] };
        const stat = statSync(this.path, { bigint: true });
        const revision = `${stat.ino}:${stat.mtimeNs}:${stat.size}`;
        if (revision === this.cachedRevision) return this.cachedState;
        let parsed: ContextState;
        try { parsed = JSON.parse(readFileSync(this.path, 'utf8')) as ContextState; }
        catch { throw new Error('Shared browser login jar could not be read'); }
        if (!Array.isArray(parsed.cookies) || !Array.isArray(parsed.origins)) throw new Error('Invalid shared browser login jar');
        this.cachedRevision = revision;
        this.cachedState = parsed;
        return parsed;
    }

    async register(context: BrowserContext, seeded: ContextState): Promise<void> {
        this.contexts.set(context, {
            observed: cookieMap(await context.cookies()),
            disk: cookieMap(seeded.cookies),
            chain: Promise.resolve(),
        });
    }

    private serialize<T>(context: BrowserContext, operation: (baseline: ContextBaseline) => Promise<T>): Promise<T> {
        const baseline = this.contexts.get(context);
        if (!baseline) return Promise.reject(new Error('Browser context has no login baseline'));
        const run = baseline.chain.then(() => operation(baseline), () => operation(baseline));
        baseline.chain = run.catch(() => { });
        return run;
    }

    refresh(context: BrowserContext): Promise<void> {
        return this.serialize(context, async (baseline) => {
            const latest = cookieMap(this.read().cookies);
            const changed = [...latest].filter(([key, cookie]) => !sameCookie(cookie, baseline.disk.get(key)));
            for (const [key, previous] of baseline.disk) {
                if (latest.has(key)) continue;
                await context.clearCookies({ name: previous.name, domain: previous.domain, path: previous.path });
                baseline.observed.delete(key);
            }
            if (changed.length) {
                const nowSeconds = Date.now() / 1000;
                const active = changed.filter(([, cookie]) => cookie.expires === -1 || cookie.expires > nowSeconds);
                if (active.length) await context.addCookies(active.map(([, cookie]) => cookie));
                for (const [key, cookie] of changed) {
                    if (cookie.expires !== -1 && cookie.expires <= nowSeconds) {
                        await context.clearCookies({ name: cookie.name, domain: cookie.domain, path: cookie.path });
                        baseline.observed.delete(key);
                    } else baseline.observed.set(key, cookie);
                }
            }
            baseline.disk = latest;
        }).catch(() => { throw new Error('Could not refresh shared browser login cookies; check the imported jar'); });
    }

    save(context: BrowserContext, cookiesOnly = false): Promise<void> {
        return this.serialize(context, async (baseline) => {
            const current: ContextState = cookiesOnly
                ? { cookies: await context.cookies(), origins: [] }
                : await context.storageState();
            const observed = cookieMap(current.cookies);
            if (cookiesOnly && observed.size === baseline.observed.size
                && [...observed].every(([key, cookie]) => sameCookie(cookie, baseline.observed.get(key)))) return;
            await withCookieJarLock(this.path, () => {
                const diskState = this.read();
                const disk = cookieMap(diskState.cookies);
                const merged = new Map(disk);
                for (const [key, cookie] of observed) {
                    const locallyChanged = !sameCookie(cookie, baseline.observed.get(key));
                    const diskChanged = !sameCookie(disk.get(key), baseline.disk.get(key));
                    if ((locallyChanged || !disk.has(key)) && !diskChanged) merged.set(key, cookie);
                }
                for (const [key] of baseline.observed) {
                    if (!observed.has(key) && sameCookie(disk.get(key), baseline.disk.get(key))) merged.delete(key);
                }
                const storage = cookiesOnly ? diskState : mergeStorageState(diskState as StorageState, current as StorageState);
                const output = { ...storage, cookies: [...merged.values()] };
                if (JSON.stringify(output) !== JSON.stringify(diskState)) {
                    const temporary = `${this.path}.tmp-${randomUUID()}`;
                    try {
                        writeFileSync(temporary, JSON.stringify(output), { mode: 0o600 });
                        renameSync(temporary, this.path);
                    } finally { rmSync(temporary, { force: true }); }
                    this.cachedRevision = null;
                }
                baseline.observed = observed;
                for (const [key, cookie] of merged) {
                    if (sameCookie(cookie, observed.get(key))) baseline.disk.set(key, cookie);
                }
                for (const [key] of baseline.disk) {
                    if (!merged.has(key) && !observed.has(key)) baseline.disk.delete(key);
                }
            });
        });
    }
}
