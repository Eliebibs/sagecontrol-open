import { beforeEach, describe, expect, it } from 'vitest';
import { usePaneFocusStore } from './paneFocusStore';

describe('paneFocusStore', () => {
    beforeEach(() => usePaneFocusStore.getState().close());

    it('lifts one pane at a time and toggles it back', () => {
        const { toggle } = usePaneFocusStore.getState();
        toggle('a');
        expect(usePaneFocusStore.getState().leafId).toBe('a');
        toggle('b');
        expect(usePaneFocusStore.getState().leafId).toBe('b');
        toggle('b');
        expect(usePaneFocusStore.getState().leafId).toBeNull();
    });
});
