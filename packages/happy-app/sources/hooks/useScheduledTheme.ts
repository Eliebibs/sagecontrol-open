import * as React from 'react';
import { AppState, Platform } from 'react-native';
import { UnistylesRuntime } from 'react-native-unistyles';
import * as SystemUI from 'expo-system-ui';
import { darkTheme, lightTheme } from '@/theme';
import { resolveScheduledTheme, nextScheduleBoundary } from '@/utils/themeSchedule';
import { useLocalSetting } from '@/sync/storage';

function applyTheme(name: 'light' | 'dark') {
    UnistylesRuntime.setAdaptiveThemes(false);
    if (UnistylesRuntime.themeName !== name) {
        UnistylesRuntime.setTheme(name);
    }
    const color = name === 'dark' ? darkTheme.colors.groupped.background : lightTheme.colors.groupped.background;
    UnistylesRuntime.setRootViewBackgroundColor(color);
    SystemUI.setBackgroundColorAsync(color);
}

export function useScheduledTheme() {
    const themePreference = useLocalSetting('themePreference');

    React.useEffect(() => {
        if (themePreference !== 'schedule') {
            return;
        }

        let timer: ReturnType<typeof setTimeout> | null = null;

        const tick = () => {
            applyTheme(resolveScheduledTheme(new Date()));
            const boundary = nextScheduleBoundary(new Date());
            if (timer) clearTimeout(timer);
            timer = setTimeout(tick, boundary.getTime() - Date.now() + 1000);
        };

        tick();

        const appState = AppState.addEventListener('change', (state) => {
            if (state === 'active') tick();
        });
        const onVisible = () => {
            if (document.visibilityState === 'visible') tick();
        };
        if (Platform.OS === 'web') {
            document.addEventListener('visibilitychange', onVisible);
        }

        return () => {
            if (timer) clearTimeout(timer);
            appState.remove();
            if (Platform.OS === 'web') {
                document.removeEventListener('visibilitychange', onVisible);
            }
        };
    }, [themePreference]);
}
