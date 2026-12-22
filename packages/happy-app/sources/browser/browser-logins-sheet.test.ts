import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import TestRenderer, { act, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import type { BrowserLoginJob, BrowserLoginProfile, BrowserLoginsParams, BrowserLoginsResult } from '@slopus/happy-wire';

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), modalConfirm: vi.fn() }));
vi.mock('@/sync/apiSocket', () => ({ apiSocket: { machineRPC: mocks.rpc } }));
vi.mock('@/modal', () => ({ Modal: { confirm: mocks.modalConfirm } }));
vi.mock('react-native', () => ({
    ActivityIndicator: 'ActivityIndicator', Pressable: 'Pressable', ScrollView: 'ScrollView', View: 'View',
    useWindowDimensions: () => ({ width: 402, height: 874 }),
}));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
vi.mock('@/components/RoundButton', () => ({ RoundButton: 'RoundButton' }));
vi.mock('@/components/StyledText', () => ({ Text: 'Text' }));
vi.mock('react-native-unistyles', () => ({
    StyleSheet: { create: () => ({}) },
    useUnistyles: () => ({ theme: {
        spacing: { lg: 16, xxxl: 40 }, browser: { loginSheetMaxWidth: 480 }, iconSize: { large: 24 },
        colors: { accent: 'accent', textSecondary: 'secondary' },
    } }),
}));

import { BrowserLoginsSheet } from './BrowserLoginsSheet';

const profile: BrowserLoginProfile = { browser: 'chrome', browserLabel: 'Chrome', profileId: 'Profile 1', profileLabel: 'Synthetic work' };
const preview: BrowserLoginJob = {
    id: 'preview-1', kind: 'preview', status: 'complete', browser: 'chrome', profileId: 'Profile 1',
    summary: { importable: 12, skipped: 2 },
};
const applied: BrowserLoginJob = { ...preview, id: 'apply-1', kind: 'apply' };
let renderer: ReactTestRenderer | null = null;

beforeEach(() => {
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.useFakeTimers();
    mocks.rpc.mockReset();
    mocks.modalConfirm.mockReset();
    mocks.rpc.mockImplementation(async (_machineId: string, _method: string, params: BrowserLoginsParams): Promise<BrowserLoginsResult> => {
        if (params.op === 'list') return { ok: true, profiles: [profile] };
        if (params.op === 'preview') return { ok: true, job: preview };
        if (params.op === 'apply') return { ok: true, job: applied };
        throw new Error('Unexpected poll');
    });
});
afterEach(async () => {
    if (renderer) await act(async () => { renderer?.unmount(); renderer = null; });
    vi.useRealTimers();
    vi.unstubAllGlobals();
});

function root(): ReactTestInstance {
    if (!renderer) throw new Error('Sheet is not mounted');
    return renderer.root;
}
function button(title: string): ReactTestInstance {
    return root().find((node) => node.props.title === title);
}
function profileRow(): ReactTestInstance {
    return root().find((node) => node.props.accessibilityRole === 'radio');
}
async function press(node: ReactTestInstance): Promise<void> {
    expect(node.props.disabled).not.toBe(true);
    await act(async () => { node.props.onPress(); });
}
async function mount(): Promise<ReturnType<typeof vi.fn>> {
    const close = vi.fn(() => { renderer?.unmount(); renderer = null; });
    await act(async () => { renderer = TestRenderer.create(createElement(BrowserLoginsSheet, {
        machineId: 'synthetic-host', machineName: 'Synthetic Mini', onClose: close,
    })); });
    return close;
}
async function readyPreview(): Promise<void> {
    await press(profileRow());
    await press(button('Preview profile'));
}
function operations(): BrowserLoginsParams[] {
    return mocks.rpc.mock.calls.map((call) => call[2] as BrowserLoginsParams);
}
function deferred<T>(): { promise: Promise<T>; resolve: (value: T) => void } {
    let resolve!: (value: T) => void;
    return { promise: new Promise<T>((finish) => { resolve = finish; }), resolve: (value) => resolve(value) };
}

describe('BrowserLoginsSheet consent clicks', () => {
    it('requires profile → preview → connect → explicit inline consent, retaining preview when cancelled', async () => {
        const close = await mount();
        expect(operations()).toEqual([{ op: 'list' }]);
        expect(profileRow().props.accessibilityState.checked).toBe(false);
        expect(button('Preview profile').props.disabled).toBe(true);
        await readyPreview();
        expect(profileRow().props.accessibilityState.checked).toBe(true);
        expect(operations()).toEqual([{ op: 'list' }, { op: 'preview', browser: 'chrome', profileId: 'Profile 1' }]);

        await press(button('Connect logins'));
        expect(button('Confirm and connect').props.disabled).toBeFalsy();
        expect(profileRow().props.disabled).toBe(true);
        expect(JSON.stringify(renderer!.toJSON())).toContain('Every SageBrowser tab and agent on ');
        expect(operations()).toHaveLength(2);
        expect(mocks.modalConfirm).not.toHaveBeenCalled();
        await press(button('Cancel'));
        expect(close).not.toHaveBeenCalled();
        expect(operations()).toHaveLength(2);
        expect(profileRow().props.accessibilityState.checked).toBe(true);

        await press(button('Connect logins'));
        expect(operations()).toHaveLength(2);
        await press(button('Confirm and connect'));
        expect(operations()).toEqual([
            { op: 'list' }, { op: 'preview', browser: 'chrome', profileId: 'Profile 1' },
            { op: 'apply', previewId: 'preview-1', browser: 'chrome', profileId: 'Profile 1', confirm: true },
        ]);
        expect(JSON.stringify(renderer!.toJSON())).toContain('Logins connected');
        expect(mocks.rpc.mock.calls.every(([machineId, method]) => machineId === 'synthetic-host' && method === 'browser-logins')).toBe(true);
        await press(button('Done'));
        expect(close).toHaveBeenCalledTimes(1);
        expect(renderer).toBeNull();
    });

    it('closing inline consent never imports or opens a replacement modal', async () => {
        const close = await mount();
        await readyPreview();
        await press(button('Connect logins'));
        await press(root().findByProps({ accessibilityLabel: 'Close browser logins' }));
        await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
        expect(close).toHaveBeenCalledTimes(1);
        expect(operations().map((operation) => operation.op)).toEqual(['list', 'preview']);
        expect(mocks.modalConfirm).not.toHaveBeenCalled();
    });

    it.each(['list', 'preview', 'apply'] as const)('ignores delayed %s response after close/unmount', async (phase) => {
        const pending = deferred<BrowserLoginsResult>();
        if (phase === 'list') mocks.rpc.mockReturnValueOnce(pending.promise);
        const close = await mount();
        if (phase === 'preview') {
            await press(profileRow());
            mocks.rpc.mockReturnValueOnce(pending.promise);
            await press(button('Preview profile'));
        } else if (phase === 'apply') {
            await readyPreview();
            await press(button('Connect logins'));
            mocks.rpc.mockReturnValueOnce(pending.promise);
            await press(button('Confirm and connect'));
        }
        const requested = operations();
        await press(button('Close'));
        await act(async () => {
            pending.resolve(phase === 'list' ? { ok: true, profiles: [profile], job: { ...applied, status: 'running' } }
                : { ok: true, job: { ...(phase === 'apply' ? applied : preview), status: 'running' } });
            await vi.advanceTimersByTimeAsync(5000);
        });
        expect(close).toHaveBeenCalledTimes(1);
        expect(renderer).toBeNull();
        expect(operations()).toEqual(requested);
        expect(vi.getTimerCount()).toBe(0);
    });

    it('aborts an active job poll on close without cancelling the already confirmed host import', async () => {
        mocks.rpc.mockResolvedValueOnce({ ok: true, profiles: [profile], job: { ...applied, status: 'running' } });
        await mount();
        expect(button('Working…').props.disabled).toBe(true);
        expect(profileRow().props.accessibilityState.checked).toBe(true);
        const pending = deferred<BrowserLoginsResult>();
        mocks.rpc.mockReturnValueOnce(pending.promise);
        await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
        expect(operations()).toEqual([{ op: 'list' }, { op: 'status', requestId: 'apply-1' }]);
        await press(button('Close'));
        await act(async () => { pending.resolve({ ok: true, job: applied }); await vi.advanceTimersByTimeAsync(5000); });
        expect(operations()).toEqual([{ op: 'list' }, { op: 'status', requestId: 'apply-1' }]);
        expect(vi.getTimerCount()).toBe(0);
    });
});
