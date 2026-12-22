import { describe, expect, it } from 'vitest';
import { hiddenEdges } from './scrollEdges';

describe('hiddenEdges', () => {
    it('shows nothing when the content fits', () => {
        expect(hiddenEdges(0, 716, 716)).toEqual({ left: false, right: false });
        expect(hiddenEdges(0, 716, 700)).toEqual({ left: false, right: false });
    });

    it('ignores sub-pixel overflow, which is layout noise rather than hidden content', () => {
        expect(hiddenEdges(0, 716, 716.6)).toEqual({ left: false, right: false });
    });

    it('marks the right edge at the start of a wide table', () => {
        expect(hiddenEdges(0, 716, 892)).toEqual({ left: false, right: true });
    });

    it('marks both edges mid-scroll', () => {
        expect(hiddenEdges(80, 716, 892)).toEqual({ left: true, right: true });
    });

    it('marks only the left edge once scrolled to the end', () => {
        expect(hiddenEdges(176, 716, 892)).toEqual({ left: true, right: false });
        expect(hiddenEdges(190, 716, 892)).toEqual({ left: true, right: false });
    });

    it('treats an unmeasured viewport as nothing to show', () => {
        expect(hiddenEdges(0, 0, 0)).toEqual({ left: false, right: false });
    });
});
