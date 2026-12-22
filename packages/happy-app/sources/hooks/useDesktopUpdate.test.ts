import { beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
    invoke: vi.fn(),
    appStateChange: null as ((state: string) => void) | null,
    removeListener: vi.fn(),
}));

vi.mock('@tauri-apps/api/core', () => ({ invoke: mocks.invoke }));
vi.mock('react-native', () => ({
    AppState: {
        addEventListener: vi.fn((_event: string, listener: (state: string) => void) => {
            mocks.appStateChange = listener;
            return { remove: mocks.removeListener };
        }),
    },
}));

import { createElement } from 'react';
// @ts-ignore react-test-renderer is the headless renderer available to Vitest.
import TestRenderer, { act } from 'react-test-renderer';
import { useDesktopUpdate, type DesktopUpdate } from './useDesktopUpdate';

async function renderDesktopUpdate(): Promise<{
    current: () => DesktopUpdate;
    unmount: () => Promise<void>;
}> {
    let value: DesktopUpdate | null = null;
    let renderer: ReturnType<typeof TestRenderer.create>;
    function Probe() {
        value = useDesktopUpdate();
        return null;
    }
    await act(async () => {
        renderer = TestRenderer.create(createElement(Probe));
    });
    await flushEffects();
    return {
        current: () => {
            if (!value) throw new Error('desktop update hook did not render');
            return value;
        },
        unmount: async () => {
            await act(async () => renderer.unmount());
        },
    };
}

async function flushEffects(): Promise<void> {
    await act(async () => {
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
    });
}

async function emitAppActive(): Promise<void> {
    await act(async () => {
        mocks.appStateChange?.('active');
    });
    await flushEffects();
}

describe('useDesktopUpdate', () => {
    beforeEach(() => {
        mocks.invoke.mockReset();
        mocks.removeListener.mockReset();
        mocks.appStateChange = null;
        vi.stubGlobal('window', { __TAURI_INTERNALS__: {} });
    });

    it('reports no staged update when the running and installed builds match', async () => {
        mocks.invoke.mockResolvedValue({ runningBuildId: 'build-a', installedBuildId: 'build-a' });

        const hook = await renderDesktopUpdate();

        expect(hook.current()).toMatchObject({ updateReady: false, pendingBuildId: null, checkFailed: false });
        expect(mocks.invoke).toHaveBeenCalledWith('desktop_build_ids');
        await hook.unmount();
    });

    it('detects an update already staged before the first check', async () => {
        mocks.invoke.mockResolvedValue({ runningBuildId: 'build-a', installedBuildId: 'build-b' });

        const hook = await renderDesktopUpdate();

        expect(hook.current()).toMatchObject({ updateReady: true, pendingBuildId: 'build-b', checkFailed: false });
        await hook.unmount();
    });

    it('detects a bundle swapped onto disk after launch', async () => {
        mocks.invoke.mockResolvedValueOnce({ runningBuildId: 'build-a', installedBuildId: 'build-a' });
        const hook = await renderDesktopUpdate();
        mocks.invoke.mockResolvedValue({ runningBuildId: 'build-a', installedBuildId: 'build-b' });

        await emitAppActive();

        expect(hook.current()).toMatchObject({ updateReady: true, pendingBuildId: 'build-b' });
        await hook.unmount();
    });

    it('surfaces a persistently broken native check', async () => {
        mocks.invoke.mockRejectedValue(new Error('command missing'));
        const hook = await renderDesktopUpdate();

        await emitAppActive();
        await emitAppActive();

        expect(hook.current().checkFailed).toBe(true);
        await hook.unmount();
    });
});
