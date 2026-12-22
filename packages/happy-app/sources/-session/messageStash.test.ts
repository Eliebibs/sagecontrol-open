import { describe, expect, it, beforeEach } from 'vitest';
import { useMessageStashStore, stashPreview } from './messageStash';

const img = (name: string) => ({
    id: name, uri: `file:///tmp/${name}`, width: 1, height: 1,
    mimeType: 'image/jpeg', name, size: 1, kind: 'image' as const,
});

describe('message stash store', () => {
    beforeEach(() => {
        useMessageStashStore.setState({ stashes: {} });
    });

    it('stashes and pops per session, images included', () => {
        const store = useMessageStashStore.getState();
        store.stash('s1', { text: 'park me', images: [img('a.jpg')] });
        store.stash('s2', { text: 'other session', images: [] });

        const popped = useMessageStashStore.getState().pop('s1');
        expect(popped?.text).toBe('park me');
        expect(popped?.images).toHaveLength(1);
        expect(useMessageStashStore.getState().stashes['s1']).toBeUndefined();
        expect(useMessageStashStore.getState().stashes['s2']?.text).toBe('other session');
    });

    it('pop on an empty session returns null without side effects', () => {
        expect(useMessageStashStore.getState().pop('nothing')).toBeNull();
    });

    it('preview flattens whitespace and truncates with an ellipsis', () => {
        const entry = { text: 'line one\nline   two that keeps going well past the limit for sure', images: [], stashedAt: 0 };
        expect(stashPreview(entry, 20)).toBe('line one line two th…');
        expect(stashPreview({ ...entry, text: 'short' }, 20)).toBe('short');
    });
});
