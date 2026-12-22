import * as React from 'react';
import { View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';
import { useIsTablet } from '@/utils/responsive';
import { EmptySessionsTablet } from './EmptySessionsTablet';
import { PhoneShell } from '@/phone/PhoneShell';
import type { PhoneTab } from '@/phone/PhoneTabBar';

type LegacyTab = 'sessions' | 'inbox' | 'guild' | 'settings';

interface MainViewProps {
    variant: 'phone';
    initialTab?: LegacyTab;
}

const TAB_MAP: Record<LegacyTab, PhoneTab> = { sessions: 'fleet', guild: 'fleet', inbox: 'inbox', settings: 'you' };

const styles = StyleSheet.create(() => ({
    fill: { flex: 1, flexBasis: 0, flexGrow: 1 },
}));

export const MainView = React.memo(({ initialTab = 'sessions' }: MainViewProps) => {
    const isTablet = useIsTablet();
    if (isTablet) {
        return (
            <View style={styles.fill}>
                <EmptySessionsTablet />
            </View>
        );
    }
    return <PhoneShell initialTab={TAB_MAP[initialTab]} />;
});
