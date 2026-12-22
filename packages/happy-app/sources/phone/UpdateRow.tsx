import * as React from 'react';
import { Platform } from 'react-native';
import { useRouter } from 'expo-router';

import { OrbitIcon, OrbitRow } from '@/orbit';
import { useUpdates } from '@/hooks/useUpdates';
import { useChangelog } from '@/hooks/useChangelog';
import { useNativeUpdate } from '@/hooks/useNativeUpdate';
import { openExternalUrl } from '@/utils/openExternalUrl';
import { t } from '@/text';

export const UpdateRow = React.memo(() => {
    const { updateAvailable, reloadApp } = useUpdates();
    const { hasUnread, markAsRead } = useChangelog();
    const updateUrl = useNativeUpdate();
    const router = useRouter();

    if (updateUrl) {
        return (
            <OrbitRow
                leading={<OrbitIcon name="forward" tone="core" />}
                title={t('updateBanner.nativeUpdateAvailable')}
                subtitle={Platform.OS === 'ios' ? t('updateBanner.tapToUpdateAppStore') : t('updateBanner.tapToUpdatePlayStore')}
                onPress={() => openExternalUrl(updateUrl)}
            />
        );
    }
    if (updateAvailable) {
        return (
            <OrbitRow
                leading={<OrbitIcon name="forward" tone="core" />}
                title={t('updateBanner.updateAvailable')}
                subtitle={t('updateBanner.pressToApply')}
                onPress={reloadApp}
            />
        );
    }
    if (hasUnread) {
        return (
            <OrbitRow
                leading={<OrbitIcon name="sage" tone="soft" />}
                title={t('updateBanner.whatsNew')}
                subtitle={t('updateBanner.seeLatest')}
                onPress={() => {
                    router.push('/changelog');
                    setTimeout(() => { markAsRead(); }, 1000);
                }}
            />
        );
    }
    return null;
});
