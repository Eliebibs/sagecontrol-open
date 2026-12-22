import * as React from 'react';
import { AppState, Platform, type View } from 'react-native';
import { useIsFocused } from '@react-navigation/native';
import { isTauri } from '@/utils/isTauri';

export function useBrowserVisibility(ref: React.RefObject<View | null>): boolean {
    const screenFocused = useIsFocused();
    const [visible, setVisible] = React.useState(Platform.OS !== 'web' && AppState.currentState === 'active');
    React.useEffect(() => {
        if (Platform.OS !== 'web') {
            const subscription = AppState.addEventListener('change', (state) => setVisible(state === 'active'));
            return () => subscription.remove();
        }
        const element = ref.current as unknown as HTMLElement | null;
        if (!element) return;
        let disposed = false;
        let checking = false;
        const desktopWindow = isTauri()
            ? import('@tauri-apps/api/window').then(({ getCurrentWindow }) => getCurrentWindow()).catch(() => null)
            : null;
        const check = () => {
            const rect = element.getBoundingClientRect();
            if (rect.width <= 1 || rect.height <= 1) { setVisible(false); return; }
            if (!desktopWindow) { setVisible(document.visibilityState !== 'hidden'); return; }
            if (checking) return;
            checking = true;
            void desktopWindow.then(async (shell) => {
                if (!shell) return document.visibilityState !== 'hidden';
                const [shown, minimized] = await Promise.all([shell.isVisible(), shell.isMinimized()]);
                return shown && !minimized;
            }).catch(() => document.visibilityState !== 'hidden').then((shown) => {
                checking = false;
                if (disposed) return;
                const currentRect = element.getBoundingClientRect();
                setVisible(shown && currentRect.width > 1 && currentRect.height > 1);
            });
        };
        const observer = new ResizeObserver(check);
        observer.observe(element);
        document.addEventListener('visibilitychange', check);
        const timer = setInterval(check, 1000);
        check();
        return () => { disposed = true; observer.disconnect(); clearInterval(timer); document.removeEventListener('visibilitychange', check); };
    }, [ref]);
    return visible && screenFocused;
}
