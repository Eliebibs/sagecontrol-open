import { describe, expect, it } from 'vitest';
import { frameLayout } from './frame-layout';

describe('pixel-aligned shared frames', () => {
    it('does not resample native text to fit fractional split-pane sizes', () => {
        const layout = frameLayout({ width: 901.7, height: 638.3 }, { width: 902, height: 638 }, 2);
        expect(layout.width).toBe(902);
        expect(layout.height).toBe(638);
        expect(layout.left * 2).toBe(Math.round(layout.left * 2));
        expect(layout.top * 2).toBe(Math.round(layout.top * 2));
    });
    it('contains another viewer’s page without stretching or cropping its edges', () => {
        const layout = frameLayout({ width: 400, height: 800 }, { width: 1200, height: 600 }, 2);
        expect(layout).toEqual({ width: 400, height: 200, left: 0, top: 300 });
    });
    it('fills an exact portrait viewport to every edge', () => {
        expect(frameLayout({ width: 1744, height: 2080 }, { width: 1744, height: 2080 }, 1))
            .toEqual({ width: 1744, height: 2080, left: 0, top: 0 });
    });
    it('aligns to actual display pixels even when the pane starts at a fractional position', () => {
        const layout = frameLayout({ x: 300.3, y: 20.1, width: 901.7, height: 638.3 }, { width: 902, height: 638 }, 2);
        expect((300.3 + layout.left) * 2).toBe(Math.round((300.3 + layout.left) * 2));
        expect((20.1 + layout.top) * 2).toBe(Math.round((20.1 + layout.top) * 2));
    });
});
