import { describe, expect, test } from 'vitest';
import {
    applyRouteHistoryPathname,
    canUseRouteBack,
    createRouteHistory,
    getKeyboardNavigationDirection,
    getMouseNavigationDirection,
    isBareWorkspacePathname,
} from './browserNavigation';

describe('browser navigation shortcuts', () => {
    test('initial route sync does not create a back entry', () => {
        const history = createRouteHistory('/session/one');

        const next = applyRouteHistoryPathname(history, '/session/one', null);

        expect(next).toEqual({
            stack: ['/session/one'],
            cursor: 0,
        });
    });

    test('regular navigation pushes entries and trims forward history', () => {
        let history = createRouteHistory('/one');
        history = applyRouteHistoryPathname(history, '/two', null);
        history = applyRouteHistoryPathname(history, '/three', null);
        history = applyRouteHistoryPathname(history, '/two', 'back');

        const next = applyRouteHistoryPathname(history, '/four', null);

        expect(next).toEqual({
            stack: ['/one', '/two', '/four'],
            cursor: 2,
        });
    });

    test('workspace switches replace the custom history entry too', () => {
        let history = createRouteHistory('/');
        history = applyRouteHistoryPathname(history, '/session/one', null);

        for (let index = 0; index < 100; index += 1) {
            history = applyRouteHistoryPathname(history, `/session/${index}`, null);
        }

        expect(history).toEqual({
            stack: ['/', '/session/99'],
            cursor: 1,
        });
    });

    test('workspace detection excludes detail routes', () => {
        expect(isBareWorkspacePathname('/session/one')).toBe(true);
        expect(isBareWorkspacePathname('/session/folder%2Fname')).toBe(true);
        expect(isBareWorkspacePathname('/session/one/info')).toBe(false);
        expect(isBareWorkspacePathname('/session/one/file')).toBe(false);
        expect(isBareWorkspacePathname('/')).toBe(false);
        expect(isBareWorkspacePathname(null)).toBe(false);
    });

    test('opening a workspace from a detail route preserves that Back entry', () => {
        let history = createRouteHistory('/');
        history = applyRouteHistoryPathname(history, '/session/one', null);
        history = applyRouteHistoryPathname(history, '/session/one/info', null);
        history = applyRouteHistoryPathname(history, '/session/two', null);

        expect(history).toEqual({
            stack: ['/', '/session/one', '/session/one/info', '/session/two'],
            cursor: 3,
        });
    });

    test('workspace replacement preserves forward history', () => {
        let history = createRouteHistory('/');
        history = applyRouteHistoryPathname(history, '/session/one', null);
        history = applyRouteHistoryPathname(history, '/session/one/info', null);
        history = applyRouteHistoryPathname(history, '/session/one', 'back');

        history = applyRouteHistoryPathname(history, '/session/two', null);

        expect(history).toEqual({
            stack: ['/', '/session/two', '/session/one/info'],
            cursor: 1,
        });
    });

    test('marked back and forward movements move the cursor instead of pushing duplicates', () => {
        let history = createRouteHistory('/one');
        history = applyRouteHistoryPathname(history, '/two', null);
        history = applyRouteHistoryPathname(history, '/three', null);

        history = applyRouteHistoryPathname(history, '/two', 'back');
        expect(history).toEqual({
            stack: ['/one', '/two', '/three'],
            cursor: 1,
        });

        history = applyRouteHistoryPathname(history, '/three', 'forward');
        expect(history).toEqual({
            stack: ['/one', '/two', '/three'],
            cursor: 2,
        });
    });

    test('route back only runs when React Navigation can actually go back', () => {
        let history = createRouteHistory('/');
        history = applyRouteHistoryPathname(history, '/session/one', null);

        expect(canUseRouteBack(history, true)).toBe(true);
        expect(canUseRouteBack(history, false)).toBe(false);
    });

    test('mouse side buttons map to browser history directions', () => {
        expect(getMouseNavigationDirection({ button: 3 })).toBe('back');
        expect(getMouseNavigationDirection({ button: 4 })).toBe('forward');
        expect(getMouseNavigationDirection({ button: 1 })).toBeNull();
    });

    test('Escape maps to back only when it is unmodified and unhandled', () => {
        expect(getKeyboardNavigationDirection({
            key: 'Escape',
            defaultPrevented: false,
            altKey: false,
            ctrlKey: false,
            metaKey: false,
            shiftKey: false,
        })).toBe('back');
        expect(getKeyboardNavigationDirection({
            key: 'Escape',
            defaultPrevented: true,
            altKey: false,
            ctrlKey: false,
            metaKey: false,
            shiftKey: false,
        })).toBeNull();
        expect(getKeyboardNavigationDirection({
            key: 'Escape',
            defaultPrevented: false,
            altKey: false,
            ctrlKey: false,
            metaKey: true,
            shiftKey: false,
        })).toBeNull();
    });
});
