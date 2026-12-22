import { describe, expect, it } from 'vitest';

import { pruneClosedSideChatIds } from './sideChatProjection';

describe('pruneClosedSideChatIds', () => {
    it('preserves optimistic close markers while the projection is disabled', () => {
        const closedIds = new Set(['closed-side-chat']);

        const result = pruneClosedSideChatIds(closedIds, [], false);

        expect(result).toBe(closedIds);
        expect(result).toEqual(new Set(['closed-side-chat']));
    });

    it('prunes markers only after the enabled projection proves they left the store', () => {
        const closedIds = new Set(['archived', 'still-live']);

        const result = pruneClosedSideChatIds(closedIds, ['still-live'], true);

        expect(result).toEqual(new Set(['still-live']));
    });
});
