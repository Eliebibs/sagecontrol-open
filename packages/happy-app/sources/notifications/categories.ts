import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { t } from '@/text';

export const NOTIFICATION_CATEGORY_DECISION = 'decision';
export const NOTIFICATION_CATEGORY_READY = 'ready';

export const NOTIFICATION_ACTION_ALLOW = 'allow';
export const NOTIFICATION_ACTION_DENY = 'deny';
export const NOTIFICATION_ACTION_OPEN = 'open';

export async function registerNotificationCategories(): Promise<void> {
    if (Platform.OS !== 'ios') return;
    try {
        await Notifications.setNotificationCategoryAsync(NOTIFICATION_CATEGORY_DECISION, [
            {
                identifier: NOTIFICATION_ACTION_ALLOW,
                buttonTitle: t('inbox.allow'),
                options: { opensAppToForeground: false },
            },
            {
                identifier: NOTIFICATION_ACTION_DENY,
                buttonTitle: t('inbox.deny'),
                options: { opensAppToForeground: false, isDestructive: true },
            },
        ]);
        await Notifications.setNotificationCategoryAsync(NOTIFICATION_CATEGORY_READY, [
            {
                identifier: NOTIFICATION_ACTION_OPEN,
                buttonTitle: t('common.open'),
                options: { opensAppToForeground: true },
            },
        ]);
    } catch (error) {
        console.log('Failed to register notification categories:', error);
    }
}
