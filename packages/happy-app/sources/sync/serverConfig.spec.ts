import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';

const mmkvStore = new Map<string, string>();
vi.mock('react-native-mmkv', () => ({
    MMKV: class {
        getString(k: string) { return mmkvStore.get(k); }
        set(k: string, v: string) { mmkvStore.set(k, v); }
        delete(k: string) { mmkvStore.delete(k); }
    },
}));

const UPSTREAM = 'https://api.cluster-fluster.com';

async function loadFresh() {
    vi.resetModules();
    return await import('./serverConfig');
}

beforeEach(() => {
    mmkvStore.clear();
    delete process.env.EXPO_PUBLIC_HAPPY_SERVER_URL;
    (globalThis as any).__DEV__ = false;
    (globalThis as any).__HAPPY_CONFIG__ = undefined;
});
afterEach(() => { delete (globalThis as any).__DEV__; });

describe('serverConfig — relay choice', () => {
    it('a build with no env var falls back to the public relay', async () => {
        const { getServerUrl } = await loadFresh();
        expect(getServerUrl()).toBe(UPSTREAM);
    });

    it('the env var still wins when a build supplies one (dev envs, self-host)', async () => {
        process.env.EXPO_PUBLIC_HAPPY_SERVER_URL = 'http://localhost:3005';
        const { getServerUrl } = await loadFresh();
        expect(getServerUrl()).toBe('http://localhost:3005');
    });

    it('an explicit user override still wins over everything', async () => {
        mmkvStore.set('custom-server-url', 'https://my-own-relay.example');
        const { getServerUrl } = await loadFresh();
        expect(getServerUrl()).toBe('https://my-own-relay.example');
    });

    it('the default relay is NOT reported as a custom server', async () => {
        const { isUsingCustomServer } = await loadFresh();
        expect(isUsingCustomServer()).toBe(false);
    });

    it('a genuinely bespoke server IS reported as custom', async () => {
        mmkvStore.set('custom-server-url', 'https://someone-elses.example');
        const { isUsingCustomServer } = await loadFresh();
        expect(isUsingCustomServer()).toBe(true);
    });

    it('dev builds keep the upstream fallback (unchanged local behaviour)', async () => {
        (globalThis as any).__DEV__ = true;
        const { getServerUrl } = await loadFresh();
        expect(getServerUrl()).toBe(UPSTREAM);
    });
});
