import { useAuth } from '@/auth/AuthContext';
import { VoiceFloat } from './VoiceFloat';
import * as React from 'react';
import { Drawer } from 'expo-router/drawer';
import { useIsTablet, useHeaderHeight } from '@/utils/responsive';
import { FleetRail } from '@/fleet/FleetRail';
import { Platform, View } from 'react-native';
import { useLocalSetting } from '@/sync/storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUnistyles } from 'react-native-unistyles';
import { isTauri } from '@/utils/isTauri';

export const SidebarNavigator = React.memo(() => {
    const auth = useAuth();
    const { theme } = useUnistyles();
    const isTablet = useIsTablet();
    const sidebarCollapsed = useLocalSetting('sidebarCollapsed');
    const isDesktopLayout = auth.isAuthenticated && isTablet;
    const { fleetWidth, fleetRail } = theme.orbit.size;
    const drawerWidth = sidebarCollapsed ? fleetRail : fleetWidth;
    const panelColor = theme.orbit.colors.panel;
    const { duration, easing } = theme.orbit.motion;

    const drawerNavigationOptions = React.useMemo(() => {
        if (!isDesktopLayout) {
            // Non-tablet: use front drawer, hidden
            return {
                lazy: false,
                headerShown: false,
                drawerType: 'front' as const,
                swipeEnabled: false,
                drawerStyle: {
                    width: 0,
                    display: 'none' as const,
                },
            };
        }

        return {
            lazy: false,
            headerShown: false,
            drawerType: 'permanent' as const,
            drawerStyle: {
                backgroundColor: panelColor,
                borderRightWidth: 0,
                width: drawerWidth,
                overflow: 'hidden' as const,
                ...(Platform.OS === 'web' ? {
                    transitionProperty: 'width',
                    transitionDuration: `${duration.move}ms`,
                    transitionTimingFunction: easing.move,
                } : null),
            } as any,
            swipeEnabled: false,
            drawerActiveTintColor: 'transparent',
            drawerInactiveTintColor: 'transparent',
            drawerItemStyle: { display: 'none' as const },
            drawerLabelStyle: { display: 'none' as const },
        };
    }, [isDesktopLayout, drawerWidth, panelColor, duration.move, easing.move]);

    const drawerContent = React.useCallback(() => <FleetRail />, []);

    return (
        <View style={{ flex: 1 }}>
            <Drawer
                screenOptions={drawerNavigationOptions}
                drawerContent={isDesktopLayout ? drawerContent : undefined}
            />
            {isDesktopLayout && <DragStrip />}
            <VoiceFloat />
        </View>
    );
});

const DragStrip = React.memo(() => {
    const safeArea = useSafeAreaInsets();
    const headerHeight = useHeaderHeight();
    const inTauri = isTauri();
    if (!inTauri) return null;
    return (
        <View
            style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: safeArea.top + headerHeight,
                zIndex: 1100,
            }}
            pointerEvents="box-none"
            {...({ dataSet: { tauriDragRegion: 'true' } } as object)}
        />
    );
});
