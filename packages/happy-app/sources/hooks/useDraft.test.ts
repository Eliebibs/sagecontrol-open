import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import TestRenderer, { act } from 'react-test-renderer';

const mocks = vi.hoisted(() => ({
    sessions: {} as Record<string, { draft: string | null }>,
    save: vi.fn(),
    subscribe: vi.fn(),
    remove: vi.fn(),
    listener: null as null | ((state: string) => void),
}));
vi.mock('@/sync/storage', () => ({ storage: { getState: () => ({
    sessions: mocks.sessions, updateSessionDraft: mocks.save,
}) } }));
vi.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
vi.mock('react-native', () => ({ AppState: { addEventListener: mocks.subscribe } }));
import { useDraft } from './useDraft';

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
const onChange = vi.fn();
let hook: ReturnType<typeof useDraft>;
let renderer: TestRenderer.ReactTestRenderer | undefined;
function Probe({ id, value }: { id: string; value: string }) {
    hook = useDraft(id, value, onChange);
    return null;
}
function render(value: string, id = 'a') {
    act(() => {
        const element = createElement(Probe, { id, value });
        if (renderer) renderer.update(element);
        else renderer = TestRenderer.create(element);
    });
}

describe('draft persistence lifecycle', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.clearAllMocks();
        mocks.sessions = { a: { draft: null }, b: { draft: null } };
        mocks.save.mockImplementation((id, draft) => { mocks.sessions[id].draft = draft; });
        mocks.subscribe.mockImplementation((_event, listener) => {
            mocks.listener = listener;
            return { remove: mocks.remove };
        });
    });
    afterEach(() => {
        if (renderer) act(() => renderer!.unmount());
        renderer = undefined;
        vi.useRealTimers();
    });

    it('coalesces 200 keystrokes and keeps a single background listener', () => {
        render('');
        for (let i = 1; i <= 200; i++) render('x'.repeat(i));
        expect(mocks.save).toHaveBeenCalledTimes(1);
        expect(mocks.subscribe).toHaveBeenCalledTimes(1);
        act(() => { vi.advanceTimersByTime(2000); });
        expect(mocks.save).toHaveBeenCalledTimes(2);
        expect(mocks.sessions.a.draft).toBe('x'.repeat(200));
    });

    it('flushes the latest committed text when backgrounded or unmounted', () => {
        render('');
        render('first');
        render('latest');
        act(() => mocks.listener!('background'));
        expect(mocks.sessions.a.draft).toBe('latest');
        render('final');
        act(() => renderer!.unmount());
        renderer = undefined;
        expect(mocks.sessions.a.draft).toBe('final');
        act(() => { vi.runAllTimers(); });
        expect(mocks.save).toHaveBeenCalledTimes(3);
    });

    it('flushes a departing session without writing the next session into it', () => {
        render('');
        render('first');
        render('old session pending');
        render('new session', 'b');
        expect(mocks.sessions.a.draft).toBe('old session pending');
        expect(mocks.sessions.b.draft).toBe('new session');
        act(() => { vi.runAllTimers(); });
        expect(mocks.save).toHaveBeenCalledTimes(3);
    });

    it('does not resurrect a cleared draft before the next render or on exit', () => {
        render('');
        render('first');
        render('pending sent text');
        act(() => hook.clearDraft());
        act(() => mocks.listener!('inactive'));
        act(() => renderer!.unmount());
        renderer = undefined;
        act(() => { vi.runAllTimers(); });
        expect(mocks.sessions.a.draft).toBeNull();
        expect(mocks.save).toHaveBeenCalledTimes(2);
    });

    it('hydrates a stored draft without overwriting it with the initial empty value', () => {
        mocks.sessions.a.draft = 'saved work';
        render('');
        expect(onChange).toHaveBeenCalledWith('saved work');
        act(() => { vi.runAllTimers(); });
        expect(mocks.save).not.toHaveBeenCalled();
    });
});
