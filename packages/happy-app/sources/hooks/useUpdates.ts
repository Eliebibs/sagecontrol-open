import { useEffect, useState } from 'react';
import { AppState, AppStateStatus, Platform } from 'react-native';
import * as Updates from 'expo-updates';
import { trackOtaUpdateAvailable, trackOtaUpdateApplied } from '@/track';

type PendingOtaUpdate = {
    ota_version?: string;
    ota_runtime_version?: string;
};

export type ManualCheckState = 'idle' | 'checking' | 'available' | 'upToDate' | 'unavailable' | 'error';

export function useUpdates() {
    const [updateAvailable, setUpdateAvailable] = useState(false);
    const [isChecking, setIsChecking] = useState(false);
    const [pendingUpdate, setPendingUpdate] = useState<PendingOtaUpdate | null>(null);
    const [manualState, setManualState] = useState<ManualCheckState>('idle');

    useEffect(() => {
        // Check for updates when app becomes active
        const subscription = AppState.addEventListener('change', handleAppStateChange);

        // Initial check
        checkForUpdates();

        return () => {
            subscription.remove();
        };
    }, []);

    const handleAppStateChange = (nextAppState: AppStateStatus) => {
        if (nextAppState === 'active') {
            checkForUpdates();
        }
    };

    const checkForUpdates = async () => {
        if (__DEV__) {
            // Don't check for updates in development
            return;
        }

        if (isChecking) {
            return;
        }

        setIsChecking(true);

        try {
            const update = await Updates.checkForUpdateAsync();
            if (update.isAvailable) {
                const pendingUpdate = {
                    ota_version: update.manifest.id,
                    ota_runtime_version: 'runtimeVersion' in update.manifest ? update.manifest.runtimeVersion : undefined,
                };
                await Updates.fetchUpdateAsync();
                trackOtaUpdateAvailable(pendingUpdate);
                setPendingUpdate(pendingUpdate);
                setUpdateAvailable(true);
            }
        } catch (error) {
            console.error('Error checking for updates:', error);
        } finally {
            setIsChecking(false);
        }
    };

    const manualCheck = async () => {
        if (__DEV__ || !Updates.isEnabled) {
            setManualState('unavailable');
            return;
        }
        setManualState('checking');
        try {
            const update = await Updates.checkForUpdateAsync();
            if (update.isAvailable) {
                const pending = {
                    ota_version: update.manifest.id,
                    ota_runtime_version: 'runtimeVersion' in update.manifest ? update.manifest.runtimeVersion : undefined,
                };
                await Updates.fetchUpdateAsync();
                trackOtaUpdateAvailable(pending);
                setPendingUpdate(pending);
                setUpdateAvailable(true);
                setManualState('available');
            } else {
                setManualState('upToDate');
            }
        } catch (error) {
            console.error('Error checking for updates:', error);
            setManualState('error');
        }
    };

    const reloadApp = async () => {
        trackOtaUpdateApplied(pendingUpdate ?? undefined);
        if (Platform.OS === 'web') {
            window.location.reload();
        } else {
            try {
                await Updates.reloadAsync();
            } catch (error) {
                console.error('Error reloading app:', error);
            }
        }
    };

    return {
        updateAvailable,
        isChecking,
        checkForUpdates,
        manualCheck,
        manualState,
        reloadApp,
    };
}
