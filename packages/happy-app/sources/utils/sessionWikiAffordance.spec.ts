import { describe, it, expect } from 'vitest';

import { getWikiAffordance, SIDEBAR_MIN_CONTAINER_WIDTH } from './sessionWikiAffordance';

const base = {
    hasWikiFacet: true,
    containerWidth: 1600,
    isDesktopSurface: true,
    surfacePrerequisitesMet: true,
};

describe('getWikiAffordance', () => {
    it('renders nothing when the agent has no wiki', () => {
        expect(getWikiAffordance({ ...base, hasWikiFacet: false })).toEqual({ kind: 'hidden' });
    });

    it('docks the panel when a full-width pane can hold it', () => {
        expect(getWikiAffordance(base)).toEqual({ kind: 'dock' });
    });

    it('routes instead of docking when the PANE is too narrow, however wide the window', () => {
        expect(getWikiAffordance({ ...base, containerWidth: 700 })).toEqual({ kind: 'route' });
        expect(getWikiAffordance({ ...base, containerWidth: 993 })).toEqual({ kind: 'route' });
    });

    it('treats the threshold as inclusive', () => {
        expect(getWikiAffordance({ ...base, containerWidth: SIDEBAR_MIN_CONTAINER_WIDTH }))
            .toEqual({ kind: 'dock' });
        expect(getWikiAffordance({ ...base, containerWidth: SIDEBAR_MIN_CONTAINER_WIDTH - 1 }))
            .toEqual({ kind: 'route' });
    });

    it('routes on a phone even at a wide viewport', () => {
        expect(getWikiAffordance({ ...base, isDesktopSurface: false })).toEqual({ kind: 'route' });
    });

    it('routes when the surface prerequisites are unmet rather than hiding the wiki', () => {
        expect(getWikiAffordance({ ...base, surfacePrerequisitesMet: false })).toEqual({ kind: 'route' });
    });

    it('never returns hidden while a facet exists — memory is always reachable', () => {
        for (const width of [320, 700, 1099, 1100, 2400]) {
            for (const isDesktopSurface of [true, false]) {
                for (const surfacePrerequisitesMet of [true, false]) {
                    const out = getWikiAffordance({ ...base, containerWidth: width, isDesktopSurface, surfacePrerequisitesMet });
                    expect(out.kind).not.toBe('hidden');
                }
            }
        }
    });
});
