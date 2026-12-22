export const SWIPE_ALLOW_FRACTION = 0.4;
export const SWIPE_DISMISS_FRACTION = SWIPE_ALLOW_FRACTION;

export interface SwipeDirections { right: boolean; left: boolean }

export function clampSwipeFor(translationX: number, dirs: SwipeDirections): number {
    'worklet';
    if (translationX > 0) return dirs.right ? translationX : 0;
    if (translationX < 0) return dirs.left ? translationX : 0;
    return 0;
}

export function clampSwipe(translationX: number): number {
    'worklet';
    return translationX > 0 ? translationX : 0;
}

export function swipeFractionAbs(translationX: number, width: number): number {
    'worklet';
    if (width <= 0) return 0;
    const f = Math.abs(translationX) / width;
    return f > 1 ? 1 : f;
}

export function swipeFraction(translationX: number, width: number): number {
    'worklet';
    return translationX > 0 ? swipeFractionAbs(translationX, width) : 0;
}

export function pastAllowThreshold(translationX: number, width: number): boolean {
    'worklet';
    return swipeFraction(translationX, width) >= SWIPE_ALLOW_FRACTION;
}

export function pastDismissThreshold(translationX: number, width: number): boolean {
    'worklet';
    return translationX < 0 && swipeFractionAbs(translationX, width) >= SWIPE_DISMISS_FRACTION;
}

export type SwipeOutcome = 'allow' | 'dismiss' | 'cancel';

export function swipeOutcomeFor(translationX: number, width: number, dirs: SwipeDirections): SwipeOutcome {
    'worklet';
    if (dirs.right && pastAllowThreshold(translationX, width)) return 'allow';
    if (dirs.left && pastDismissThreshold(translationX, width)) return 'dismiss';
    return 'cancel';
}

export function swipeOutcome(translationX: number, width: number): 'allow' | 'cancel' {
    'worklet';
    return pastAllowThreshold(translationX, width) ? 'allow' : 'cancel';
}

export const SWIPE_RETURN_SPRING = { damping: 40, stiffness: 400, overshootClamping: true } as const;

export const ROW_DELETE_REVEAL = 88;

export type RowSwipeOutcome = 'delete' | 'reveal' | 'cancel';

export function clampRowSwipe(translationX: number, width: number): number {
    'worklet';
    if (translationX >= 0) return 0;
    return width > 0 && translationX < -width ? -width : translationX;
}

export function rowSwipeOutcome(translationX: number, width: number): RowSwipeOutcome {
    'worklet';
    if (translationX >= 0) return 'cancel';
    if (pastDismissThreshold(translationX, width)) return 'delete';
    if (-translationX >= ROW_DELETE_REVEAL / 2) return 'reveal';
    return 'cancel';
}
