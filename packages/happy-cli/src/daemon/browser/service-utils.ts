import { writeFileSync, chmodSync } from 'node:fs';

export interface StorageState {
    cookies?: { name: string; domain: string; path: string; expires?: number }[];
    origins?: { origin: string; localStorage?: { name: string; value: string }[] }[];
}

function cookieKey(cookie: { name: string; domain: string; path: string }): string {
    return JSON.stringify([cookie.name, cookie.domain, cookie.path]);
}

export function mergeStorageState(base: StorageState, incoming: StorageState): StorageState {
    const cookies = new Map<string, NonNullable<StorageState['cookies']>[number]>();
    for (const cookie of base.cookies ?? []) {
        cookies.set(cookieKey(cookie), cookie);
    }
    for (const cookie of incoming.cookies ?? []) {
        cookies.set(cookieKey(cookie), cookie);
    }

    const origins = new Map<string, Map<string, string>>();
    for (const state of [base, incoming]) {
        for (const origin of state.origins ?? []) {
            const entries = origins.get(origin.origin) ?? new Map<string, string>();
            for (const item of origin.localStorage ?? []) entries.set(item.name, item.value);
            origins.set(origin.origin, entries);
        }
    }

    return {
        cookies: [...cookies.values()],
        origins: [...origins].map(([origin, entries]) => ({
            origin,
            localStorage: [...entries].map(([name, value]) => ({ name, value })),
        })),
    };
}

const ALLOWED_URL_SCHEMES = new Set(['http:', 'https:', 'about:']);

export function isAllowedUrl(rawUrl: string): boolean {
    try {
        return ALLOWED_URL_SCHEMES.has(new URL(rawUrl).protocol);
    } catch {
        return false;
    }
}

const DEFAULT_SEARCH_URL = 'https://www.google.com/search?q=';

function defaultSearchUrl(): string {
    const override = process.env.SAGE_BROWSER_SEARCH_URL;
    return override && /^https?:\/\//i.test(override) ? override : DEFAULT_SEARCH_URL;
}

export const SEARCH_CONSENT_COOKIES = [
    { name: 'SOCS', value: 'CAESHAgBEhIaAB', domain: '.google.com', path: '/' },
    { name: 'CONSENT', value: 'YES+', domain: '.google.com', path: '/' },
];

const DOTLESS_HOSTS = new Set(['localhost']);

export function resolveNavigationTarget(input: string, searchUrl?: string): { url: string; searched: boolean } {
    const search = searchUrl && /^https?:\/\//i.test(searchUrl) ? searchUrl : defaultSearchUrl();
    const raw = input.trim();
    if (!raw) return { url: 'about:blank', searched: false };

    const host = raw.split(/[/?#]/, 1)[0]!.split(':', 1)[0]!.toLowerCase();
    if (DOTLESS_HOSTS.has(host)) return { url: `http://${raw}`, searched: false };

    if (/^[a-z][a-z0-9+.-]*:/i.test(raw)) return { url: raw, searched: false };
    if (/\s/.test(raw)) return { url: search + encodeURIComponent(raw), searched: true };

    const looksLikeHost = /^(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#].*)?$/i.test(raw)
        || /^\d{1,3}(?:\.\d{1,3}){3}(?::\d+)?(?:[/?#].*)?$/.test(raw);
    if (looksLikeHost) return { url: `https://${raw}`, searched: false };

    return { url: search + encodeURIComponent(raw), searched: true };
}

export function writeOwnerOnly(path: string, data: string): void {
    writeFileSync(path, data, { mode: 0o600 });
    try { chmodSync(path, 0o600); } catch {  }
}

export function errMessage(error: unknown): string {
    const raw = error instanceof Error ? error.message : String(error);
    return raw.split('\n')[0].slice(0, 500);
}

export function capBytes(text: string, maxBytes: number): { text: string; truncated: boolean } {
    const buf = Buffer.from(text, 'utf-8');
    if (buf.length <= maxBytes) return { text, truncated: false };
    return { text: buf.subarray(0, maxBytes).toString('utf-8'), truncated: true };
}
