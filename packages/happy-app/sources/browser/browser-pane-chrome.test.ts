import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import TestRenderer, { act, type ReactTestInstance, type ReactTestRenderer } from 'react-test-renderer';
import type { BrowserClientHandlers } from './browserClient';
import type { Theme } from '@/theme';

const mocks = vi.hoisted(() => ({ clients: vi.fn(), platform: { OS: 'web', select: (values: Record<string, unknown>) => values.web ?? values.default } }));
vi.mock('react-native', () => ({
    Platform: mocks.platform, KeyboardAvoidingView: 'KeyboardAvoidingView', Pressable: 'Pressable', TextInput: 'TextInput', View: 'View',
}));
vi.mock('@expo/vector-icons', () => ({ Ionicons: 'Ionicons' }));
vi.mock('expo-clipboard', () => ({ setStringAsync: vi.fn() }));
vi.mock('@/components/StyledText', () => ({ Text: 'Text' }));
vi.mock('@/sync/storage', () => ({ useLocalSetting: () => 'google' }));
vi.mock('./BrowserViewport', () => ({ BrowserViewport: 'BrowserViewport' }));
vi.mock('./BrowserAction', () => ({ BrowserAction: 'BrowserAction' }));
vi.mock('./BrowserKeyboard', () => ({ BrowserKeyboard: 'BrowserKeyboard' }));
vi.mock('./BrowserPasteButton', () => ({ BrowserPasteButton: 'BrowserPasteButton' }));
vi.mock('./use-browser-visibility', () => ({ useBrowserVisibility: () => true }));
vi.mock('react-native-unistyles', async () => {
    const { darkTheme } = await import('@/theme');
    return { StyleSheet: { create: (factory: (theme: Theme) => unknown) => factory(darkTheme as Theme), hairlineWidth: 1, absoluteFillObject: { position: 'absolute' } },
        useUnistyles: () => ({ theme: darkTheme }) };
});
vi.mock('./browserClient', () => ({ BrowserPaneClient: class {
    constructor(_machine: string, _tab: string, private handlers: BrowserClientHandlers) { mocks.clients(); }
    start() { this.handlers.onStatus('connected'); this.handlers.onState({ url: 'https://synthetic.invalid', title: 'Synthetic page', loading: false, canGoBack: false, canGoForward: false }); }
    stop() {} reconnect() {} fitToPane() { return Promise.resolve({ ok: true }); }
} }));

import { BrowserPaneView } from './BrowserPaneView';

let renderer: ReactTestRenderer | null = null;
beforeEach(() => {
    mocks.clients.mockClear();
    vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
    vi.stubGlobal('window', { addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(async () => {
    await act(async () => { renderer?.unmount(); renderer = null; });
    vi.unstubAllGlobals();
});

async function render(withChrome: boolean): Promise<void> {
    await act(async () => {
        const element = createElement(BrowserPaneView, { machineId: 'host', tabId: 'tab',
            paneChrome: withChrome ? createElement('button', { 'aria-label': 'Close pane' }) : undefined });
        if (renderer) renderer.update(element);
        else renderer = TestRenderer.create(element);
    });
}

function descendsFrom(node: ReactTestInstance, ancestor: ReactTestInstance): boolean {
    for (let parent = node.parent; parent; parent = parent.parent) if (parent === ancestor) return true;
    return false;
}

it('reserves normal-flow chrome above the address and viewport at desktop and compact widths', async () => {
    await render(true);
    const root = renderer!.root;
    const header = root.findByProps({ accessibilityLabel: 'Browser pane controls' });
    const close = root.findByProps({ 'aria-label': 'Close pane' });
    const address = root.findByProps({ accessibilityLabel: 'Address bar' });
    const viewport = root.find((node) => String(node.type) === 'BrowserViewport');
    expect(descendsFrom(close, header)).toBe(true);
    expect(descendsFrom(address, header)).toBe(false);
    expect(descendsFrom(viewport, header)).toBe(false);
    expect(header.props.style.position).not.toBe('absolute');
    expect(header.props.style.flexShrink).toBe(0);
    expect(header.findAll((node) => node.children.includes('Synthetic page'))).not.toHaveLength(0);
    const layout = root.find((node) => typeof node.props.onLayout === 'function');
    for (const width of [1024, 402, 320, 1024]) {
        await act(async () => { layout.props.onLayout({ nativeEvent: { layout: { width } } }); });
        expect(root.findByProps({ accessibilityLabel: 'Browser pane controls' })).toBe(header);
        expect(root.find((node) => String(node.type) === 'BrowserViewport')).toBe(viewport);
    }
    expect(mocks.clients).toHaveBeenCalledTimes(1);
});

it('adds no header to standalone browser routes and does not recreate the client when chrome changes', async () => {
    await render(false);
    expect(renderer!.root.findAllByProps({ accessibilityLabel: 'Browser pane controls' })).toHaveLength(0);
    await render(true);
    expect(renderer!.root.findAllByProps({ accessibilityLabel: 'Browser pane controls' })).toHaveLength(1);
    await render(false);
    expect(renderer!.root.findAllByProps({ accessibilityLabel: 'Browser pane controls' })).toHaveLength(0);
    expect(mocks.clients).toHaveBeenCalledTimes(1);
});
