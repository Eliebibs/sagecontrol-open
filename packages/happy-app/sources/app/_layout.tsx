import 'react-native-quick-base64';
import { motion } from '@/theme';
import '../theme.css';
import '@/panes/commands';
import * as React from 'react';
import * as SplashScreen from 'expo-splash-screen';
import * as Fonts from 'expo-font';
import * as Notifications from 'expo-notifications';
import * as ExpoLinking from 'expo-linking';
import { FontAwesome } from '@expo/vector-icons';
import { useRouter, ErrorBoundary as DefaultErrorBoundary } from 'expo-router';
import { useAuth } from '@/auth/AuthContext';
import { submitFeedback } from '@/feedback/feedbackClient';
import { AuthCredentials, TokenStorage } from '@/auth/tokenStorage';
import { AuthProvider } from '@/auth/AuthContext';
import { DarkTheme, DefaultTheme, ThemeProvider } from '@react-navigation/native';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { initialWindowMetrics, SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SidebarNavigator } from '@/components/SidebarNavigator';
import { DesktopUpdatePill } from '@/components/DesktopUpdatePill';
import sodium from '@/encryption/libsodium.lib';
import { View, Platform, AppState, InteractionManager } from 'react-native';
import { ModalProvider } from '@/modal';
import { PostHogProvider } from 'posthog-react-native';
import { tracking } from '@/track/tracking';
import { syncRestore } from '@/sync/sync';
import { useTrackScreens } from '@/track/useTrackScreens';
import { RealtimeProvider } from '@/realtime/RealtimeProvider';
import { FaviconPermissionIndicator } from '@/components/web/FaviconPermissionIndicator';
import { CommandPaletteProvider } from '@/components/CommandPalette/CommandPaletteProvider';
import { StatusBarProvider } from '@/components/StatusBarProvider';
// import * as SystemUI from 'expo-system-ui';
import { initConsoleLogging, setConsoleOutputEnabled } from '@/utils/consoleLogging';
import { useLocalSetting } from '@/sync/storage';
import { useUnistyles } from 'react-native-unistyles';
import { AsyncLock } from '@/utils/lock';
import { resolveNotificationResponseRoute } from '@/utils/notificationRouting';
import { registerNotificationCategories } from '@/notifications/categories';
import { decidePermission } from '@/sync/decide';
import { hasDeferredLink, linkToRoute, stashDeferredLink, takeDeferredLink } from '@/navigation/deferredLink';
import { navigateToSession } from '@/hooks/useNavigateToSession';
import { applyVoiceUpsellOverride } from '@/realtime/voiceExperiment';
import { useTauriZoom } from '@/hooks/useTauriZoom';
import { useTauriDrag } from '@/hooks/useTauriDrag';
import { useScheduledTheme } from '@/hooks/useScheduledTheme';
import { BrowserNavigationShortcuts } from '@/hooks/useBrowserNavigationShortcuts';
import { runNativeSessionSmoke } from '@/sync/nativeSessionSmoke';
import { bootMark, bootSpan } from '@/utils/bootMarks';
import { startSessionSummaryPersistence } from '@/fleet/persistSessionSummaries';
import { sync } from '@/sync/sync';
import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves } from '@/panes/paneTree';

sync.setSessionPriorityProvider(() => {
    const { tabs, activeTabId, focusedLeafId } = usePanesStore.getState();
    const ids: string[] = [];
    const ordered = [...tabs].sort((a, b) => Number(b.id === activeTabId) - Number(a.id === activeTabId));
    for (const tab of ordered) {
        for (const leaf of collectLeaves(tab.root)) {
            if ((leaf.kind && leaf.kind !== 'session') || !leaf.sessionId) continue;
            if (leaf.id === focusedLeafId) ids.unshift(leaf.sessionId); else ids.push(leaf.sessionId);
        }
    }
    return ids;
});

bootMark('layout:module-eval');

// Configure notification handler — suppress push display when app is in foreground
Notifications.setNotificationHandler({
    handleNotification: async () => {
        const isForeground = AppState.currentState === 'active';
        return {
            shouldShowAlert: !isForeground,
            shouldPlaySound: !isForeground,
            shouldSetBadge: true,
            shouldShowBanner: !isForeground,
            shouldShowList: true,
        };
    },
});

void registerNotificationCategories();

// Setup Android notification channels (required for Android 8.0+)
if (Platform.OS === 'android') {
    Notifications.setNotificationChannelAsync('default', {
        name: 'Default',
        importance: Notifications.AndroidImportance.MAX,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#FF231F7C',
    });
    Notifications.setNotificationChannelAsync('messages', {
        name: 'Messages',
        importance: Notifications.AndroidImportance.HIGH,
        vibrationPattern: [0, 250, 250, 250],
        lightColor: '#FF231F7C',
    });
}

export function ErrorBoundary(props: { error: Error; retry: () => Promise<void> }) {
    React.useEffect(() => {
        const error = props.error;
        const componentStack = (error as { componentStack?: string })?.componentStack;
        void submitFeedback({
            notes: `[crash] ${error?.message ?? String(error)}`,
            screenshot: null,
            state: {
                kind: 'error-boundary-crash',
                message: error?.message ?? String(error),
                stack: error?.stack ?? null,
                componentStack: componentStack ?? null,
                buildId: null,
                at: new Date().toISOString(),
            },
        }).catch(() => {  });
    }, [props.error]);
    return <DefaultErrorBoundary error={props.error} retry={props.retry} />;
}

// Configure splash screen
SplashScreen.setOptions({
    fade: true,
    duration: motion.duration.slow,
})
SplashScreen.preventAutoHideAsync();

// Set window background color - now handled by Unistyles
// SystemUI.setBackgroundColorAsync('white');

// Remote logging to local log server (configured via Dev > Log Server setting)
initConsoleLogging()

// Component to apply horizontal safe area padding
function HorizontalSafeAreaWrapper({ children }: { children: React.ReactNode }) {
    const insets = useSafeAreaInsets();
    return (
        <View style={{
            flex: 1,
            paddingLeft: insets.left,
            paddingRight: insets.right
        }}>
            {children}
        </View>
    );
}

let lock = new AsyncLock();
let loaded = false;

function stringifyNotificationPayload(value: unknown): string {
    try {
        const serialized = JSON.stringify(value, null, 2);
        return serialized ?? String(value);
    } catch (error) {
        return `[unserializable notification payload: ${error instanceof Error ? error.message : 'Unknown error'}]`;
    }
}

async function loadFonts() {
    await lock.inLock(async () => {
        if (loaded) {
            return;
        }
        loaded = true;
        // Check if running in Tauri
        const isTauri = Platform.OS === 'web' &&
            typeof window !== 'undefined' &&
            (window as any).__TAURI_INTERNALS__ !== undefined;

        if (!isTauri) {
            // Normal font loading for non-Tauri environments (native and regular web)
            await Fonts.loadAsync({
                ...FontAwesome.font,
            });
        } else {
            // For Tauri, skip Font Face Observer as fonts are loaded via CSS
            console.log('Do not wait for fonts to load');
            (async () => {
                try {
                    await Fonts.loadAsync({
                        ...FontAwesome.font,
                    });
                } catch (e) {
                    // Ignore
                }
            })();
        }
    });
}

function getDevEnvironmentCredentials(): AuthCredentials | null {
    if (!__DEV__ && process.env.EXPO_PUBLIC_DEV_AUTOLOGIN !== '1') {
        return null;
    }

    const token = process.env.EXPO_PUBLIC_DEV_TOKEN;
    const secret = process.env.EXPO_PUBLIC_DEV_SECRET;
    if (!token || !secret) {
        return null;
    }

    return { token, secret };
}

function getDevWebQueryCredentials(): AuthCredentials | null {
    if (!__DEV__ || Platform.OS !== 'web' || typeof window === 'undefined') {
        return null;
    }

    const params = new URLSearchParams(window.location.search);
    const token = params.get('dev_token');
    const secret = params.get('dev_secret');
    if (!token || !secret) {
        return null;
    }

    return { token, secret };
}

function DeepLinkGate() {
    const { isAuthenticated } = useAuth();
    const router = useRouter();
    const url = ExpoLinking.useLinkingURL();

    React.useEffect(() => {
        if (!url || isAuthenticated) return;
        if (linkToRoute(url)) {
            stashDeferredLink(url);
            router.replace('/');
        }
    }, [url, isAuthenticated, router]);

    React.useEffect(() => {
        if (!isAuthenticated || !hasDeferredLink()) return;
        const link = takeDeferredLink();
        const route = link ? linkToRoute(link) : null;
        if (route) router.replace(route as never);
    }, [isAuthenticated, router]);

    return null;
}

export default function RootLayout() {
    useTauriZoom();
    useTauriDrag();
    useScheduledTheme();
    const router = useRouter();
    const { theme } = useUnistyles();
    const navigationTheme = React.useMemo(() => {
        if (theme.dark) {
            return {
                ...DarkTheme,
                colors: {
                    ...DarkTheme.colors,
                    background: theme.colors.groupped.background,
                }
            }
        }
        return {
            ...DefaultTheme,
            colors: {
                ...DefaultTheme.colors,
                background: theme.colors.groupped.background,
            }
        };
    }, [theme.dark]);

    //
    // Init sequence
    //
    const [initState, setInitState] = React.useState<{ credentials: AuthCredentials | null } | null>(null);
    React.useEffect(() => {
        (async () => {
            try {
                bootMark('init:start');
                const devQueryCredentialsAtStart = getDevWebQueryCredentials();
                const [, , storedCredentials] = await Promise.all([
                    bootSpan('fonts', loadFonts),
                    bootSpan('sodium', () => sodium.ready),
                    bootSpan('credentials', () => TokenStorage.getCredentials()),
                ]);


                let credentials = storedCredentials;
                const devCredentials = devQueryCredentialsAtStart ?? getDevEnvironmentCredentials();

                if (devCredentials) {
                    const credentialsChanged = credentials?.token !== devCredentials.token
                        || credentials?.secret !== devCredentials.secret;

                    if (credentialsChanged) {
                        const saved = await TokenStorage.setCredentials(devCredentials);
                        if (saved) {
                            credentials = devCredentials;
                        }
                    }

                    if (Platform.OS === 'web' && typeof window !== 'undefined') {
                        window.history.replaceState({}, '', window.location.pathname);
                    }
                }

                if (credentials) {
                    await bootSpan('syncRestore', () => syncRestore(credentials));
                }

                bootMark('init:setInitState');
                setInitState({ credentials });
            } catch (error) {
                console.error('Error initializing:', error);
            }
        })();
    }, []);

    React.useEffect(() => {
        if (initState) {
            bootMark('layout:first-render-committed');
            InteractionManager.runAfterInteractions(() => startSessionSummaryPersistence());
            void runNativeSessionSmoke();
            setTimeout(() => {
                bootMark('splash:hide');
                SplashScreen.hideAsync();
            }, 100);
        }
    }, [initState]);

    const handledNotificationIds = React.useRef<Set<string>>(new Set());
    const handleNotificationResponse = React.useCallback(async (response: Notifications.NotificationResponse | null) => {
        if (!response) {
            console.log('[PUSH ROUTING] Notification response is null');
            return;
        }

        console.log('[PUSH ROUTING] Full notification response:\n' + stringifyNotificationPayload(response));

        const responseId = response.notification.request.identifier;
        if (handledNotificationIds.current.has(responseId)) {
            console.log(`[PUSH ROUTING] Duplicate notification response ignored: ${responseId}`);
            return;
        }

        handledNotificationIds.current.add(responseId);

        try {
            const route = resolveNotificationResponseRoute(response);
            console.log(`[PUSH ROUTING] action=${response.actionIdentifier} route: ${JSON.stringify(route)}`);
            if (!route) {
                console.log('[PUSH ROUTING] No route found in notification.request.content.data');
                return;
            }

            if (route.kind === 'decide') {
                try {
                    await decidePermission(route);
                } catch (error) {
                    console.log('[PUSH ROUTING] decide failed, opening the agent instead:', error);
                    navigateToSession(router, route.sessionId);
                }
                return;
            }
            console.log(`[PUSH ROUTING] Navigating to session: ${route.sessionId}`);
            navigateToSession(router, route.sessionId);
        } finally {
            try {
                await Notifications.clearLastNotificationResponseAsync();
            } catch (error) {
                console.log('Failed to clear last notification response:', error);
            }
        }
    }, [router]);

    React.useEffect(() => {
        if (!initState) {
            return;
        }

        let active = true;
        const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
            void handleNotificationResponse(response);
        });

        void (async () => {
            try {
                const response = await Notifications.getLastNotificationResponseAsync();
                if (active) {
                    await handleNotificationResponse(response);
                }
            } catch (error) {
                console.log('Failed to read last notification response:', error);
            }
        })();

        return () => {
            active = false;
            subscription.remove();
        };
    }, [handleNotificationResponse, initState]);

    // Track the screens
    useTrackScreens()

    // Sync console output toggle from Dev screen
    const consoleLoggingEnabled = useLocalSetting('consoleLoggingEnabled');
    const devModeEnabled = __DEV__ || useLocalSetting('devModeEnabled');
    const voiceUpsellOverride = useLocalSetting('voiceUpsellOverride');
    React.useEffect(() => {
        setConsoleOutputEnabled(consoleLoggingEnabled);
    }, [consoleLoggingEnabled]);

    React.useEffect(() => {
        if (!devModeEnabled || !voiceUpsellOverride) {
            return;
        }
        applyVoiceUpsellOverride(voiceUpsellOverride);
    }, [devModeEnabled, voiceUpsellOverride]);

    //
    // Not inited
    //

    if (!initState) {
        return null;
    }

    //
    // Boot
    //

    let providers = (
        <SafeAreaProvider initialMetrics={initialWindowMetrics}>
            <KeyboardProvider preload={false}>
                <GestureHandlerRootView
                    style={Platform.OS === 'web'
                        ? { flex: 1 }
                        : { flex: 1, backgroundColor: theme.colors.groupped.background }}
                >
                    <AuthProvider initialCredentials={initState.credentials}>
                        <ThemeProvider value={navigationTheme}>
                            <StatusBarProvider />
                            <ModalProvider>
                                <BrowserNavigationShortcuts />
                                <CommandPaletteProvider>
                                    <RealtimeProvider>
                                        <HorizontalSafeAreaWrapper>
                                            <SidebarNavigator />
                                        </HorizontalSafeAreaWrapper>
                                        <DeepLinkGate />
                                        <DesktopUpdatePill />
                                    </RealtimeProvider>
                                </CommandPaletteProvider>
                            </ModalProvider>
                        </ThemeProvider>
                    </AuthProvider>
                </GestureHandlerRootView>
            </KeyboardProvider>
        </SafeAreaProvider>
    );
    if (tracking) {
        providers = (
            <PostHogProvider client={tracking}>
                {providers}
            </PostHogProvider>
        );
    }

    return (
        <>
            <FaviconPermissionIndicator />
            {providers}
        </>
    );
}
