import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { resetRecentCommands, useCommandPalette } from './useCommandPalette';

vi.mock('react-native', () => ({}));
vi.mock('@/text', () => ({ t: (key: string) => key }));
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

let renderer: TestRenderer.ReactTestRenderer | undefined;
let palette: ReturnType<typeof useCommandPalette>;
const settingsAction = vi.fn();
const close = vi.fn();
const commands = [
    { id: 'new', title: 'New Session', group: 'Actions', action: vi.fn() },
    { id: 'settings', title: 'Settings', group: 'Actions', subtitle: 'Configure preferences', action: settingsAction },
];

function Probe() {
    palette = useCommandPalette(commands, close);
    return null;
}

function mount() {
    act(() => { renderer = TestRenderer.create(createElement(Probe)); });
}

afterEach(() => {
    resetRecentCommands();
    if (renderer) act(() => renderer!.unmount());
    renderer = undefined;
    vi.clearAllMocks();
});

describe('command palette navigation', () => {
    it('finds a padded mixed-case query and executes its result', () => {
        mount();
        act(() => palette.handleSearchChange('  SeTTings  '));
        expect(palette.sections.flatMap(category => category.commands).map(command => command.id)).toEqual(['settings']);
        act(() => palette.handleKeyPress('Enter'));
        expect(settingsAction).toHaveBeenCalledOnce();
        expect(close).toHaveBeenCalledOnce();
    });

    it('keeps an empty search selection valid and Enter harmless', () => {
        mount();
        act(() => palette.handleSearchChange('missing command'));
        act(() => palette.handleKeyPress('ArrowDown'));
        expect(palette.selectedIndex).toBe(0);
        act(() => palette.handleKeyPress('Enter'));
        expect(close).not.toHaveBeenCalled();
        expect(settingsAction).not.toHaveBeenCalled();
    });

    it('resets a previous selection when filtering and restores whitespace-only results', () => {
        mount();
        act(() => palette.handleKeyPress('ArrowDown'));
        expect(palette.selectedIndex).toBe(1);
        act(() => palette.handleSearchChange('new'));
        expect(palette.selectedIndex).toBe(0);
        act(() => palette.handleSearchChange('   '));
        expect(palette.sections.flatMap(category => category.commands)).toHaveLength(2);
    });

    it('remembers a run command and lists it first under Recent on an empty query', () => {
        mount();
        act(() => palette.handleSearchChange('new'));
        act(() => palette.handleKeyPress('Enter'));
        act(() => palette.handleSearchChange(''));
        expect(palette.sections[0].title).toBe('commandBar.groups.recent');
        expect(palette.sections[0].commands.map(command => command.id)).toEqual(['new']);
    });
});
