import { describe, expect, it } from 'vitest';
import { pagePoint, pageScale, TouchIntent, wheelPixels } from './viewport-input';

describe('cross-device coordinate mapping', () => {
    const desktop = { width: 1200, height: 800 };
    const phone = { width: 390, height: 600 };
    it('maps the displayed center to the same shared page location', () => {
        expect(pagePoint({ x: 195, y: 300 }, phone, desktop)).toEqual({ x: 600, y: 400 });
        expect(pageScale(phone, desktop)).toBe(0.325);
    });
    it('ignores letterboxes and missing frames, rather than clicking the page edge', () => {
        expect(pagePoint({ x: 100, y: 20 }, phone, desktop)).toBeNull();
        expect(pagePoint({ x: 10, y: 10 }, phone, { width: 0, height: 0 })).toBeNull();
    });
    it('normalizes Firefox line wheels and page-sized wheels', () => {
        expect(wheelPixels(3, 1, 600)).toBe(48);
        expect(wheelPixels(1, 2, 600)).toBe(600);
        expect(wheelPixels(21, 0, 600)).toBe(21);
    });
    it('keeps captured drags at the page edge without turning letterbox starts into clicks', () => {
        expect(pagePoint({ x: 500, y: 900 }, phone, desktop, true)).toEqual({ x: 1199, y: 799 });
        expect(pagePoint({ x: -30, y: -50 }, phone, desktop, true)).toEqual({ x: 0, y: 0 });
        expect(pagePoint({ x: 500, y: 900 }, phone, desktop)).toBeNull();
    });
});

describe('touch intent', () => {
    it('waits until release before clicking and tolerates finger jitter', () => {
        const gesture = new TouchIntent();
        gesture.begin({ x: 20, y: 80 });
        expect(gesture.move({ x: 22, y: 82 })).toBeNull();
        expect(gesture.end()).toEqual({ x: 20, y: 80 });
    });
    it('scrolls with the finger and never activates the link under a swipe', () => {
        const gesture = new TouchIntent();
        gesture.begin({ x: 20, y: 80 });
        expect(gesture.move({ x: 20, y: 50 })).toEqual({ x: 0, y: 30 });
        expect(gesture.move({ x: 20, y: 40 })).toEqual({ x: 0, y: 10 });
        expect(gesture.end()).toBeNull();
    });
    it('cancels interrupted and multi-touch gestures without clicking', () => {
        const gesture = new TouchIntent();
        gesture.begin({ x: 10, y: 10 });
        gesture.cancel();
        expect(gesture.end()).toBeNull();
    });
});
