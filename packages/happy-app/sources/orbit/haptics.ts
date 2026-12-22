import * as Haptics from 'expo-haptics';

export type HapticKind = 'selection' | 'confirm' | 'refuse' | 'arrive' | 'threshold' | 'menu';

export const hapticKinds: readonly HapticKind[] = ['selection', 'confirm', 'refuse', 'arrive', 'threshold', 'menu'];

export function haptic(kind: HapticKind): void {
    try {
        switch (kind) {
            case 'selection': void Haptics.selectionAsync(); break;
            case 'confirm': void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success); break;
            case 'refuse': void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning); break;
            case 'arrive': void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Rigid); break;
            case 'threshold': void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); break;
            case 'menu': void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium); break;
        }
    } catch {
    }
}
