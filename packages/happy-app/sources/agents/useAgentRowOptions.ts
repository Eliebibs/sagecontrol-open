import * as React from 'react';

import { Modal } from '@/modal';
import { storage } from '@/sync/storage';
import { t } from '@/text';

export function useAgentRowOptions(onMarked?: (label: string) => void) {
    return React.useCallback((sessionId: string, name: string) => {
        const alreadyUnread = storage.getState().unreadSessionIds.has(sessionId);

        const buttons: Array<{ text: string; onPress?: () => void; style?: 'cancel' | 'destructive' | 'default' }> = [];
        if (!alreadyUnread) {
            buttons.push({
                text: t('sidebar.markUnread'),
                onPress: () => {
                    storage.getState().markSessionUnread(sessionId);
                    onMarked?.(t('sidebar.markUnread'));
                },
            });
        }
        buttons.push({ text: t('common.cancel'), style: 'cancel' });

        if (buttons.length === 1) return;

        Modal.alert(name, undefined, buttons);
    }, [onMarked]);
}
