export type { HapticKind } from './haptics';
import type { HapticKind } from './haptics';

export const hapticKinds: readonly HapticKind[] = ['selection', 'confirm', 'refuse', 'arrive', 'threshold', 'menu'];

export function haptic(_kind: HapticKind): void {
}
