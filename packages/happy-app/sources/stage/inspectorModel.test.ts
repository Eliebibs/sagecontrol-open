import { describe, expect, it } from 'vitest';
import { inspectorPanels, resolveInspectorPanel } from './inspectorModel';

describe('inspector segments', () => {
    it('always offers the six base segments in order', () => {
        expect(inspectorPanels({ wiki: false, sideChat: false })).toEqual(['changes', 'files', 'browser', 'docs', 'info', 'usage']);
    });
    it('adds wiki and side chat only when available', () => {
        expect(inspectorPanels({ wiki: true, sideChat: true }).slice(-2)).toEqual(['wiki', 'sideChat']);
    });
    it('falls back to changes for stale persisted values', () => {
        const available = inspectorPanels({ wiki: false, sideChat: false });
        expect(resolveInspectorPanel('wiki', available)).toBe('changes');
        expect(resolveInspectorPanel('usage', available)).toBe('usage');
        expect(resolveInspectorPanel(undefined, available)).toBe('changes');
    });
});
