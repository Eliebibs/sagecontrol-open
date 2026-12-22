import * as React from 'react';
import { Text, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';
import { useLocalSetting, useRealtimeStatus } from '@/sync/storage';
import { VoiceWaveform } from '@/components/VoiceWaveform';
import { useDeviceType } from '@/utils/responsive';

export const VoiceFloat = React.memo(() => {
    const realtimeStatus = useRealtimeStatus();
    const sidebarCollapsed = useLocalSetting('sidebarCollapsed');
    const deviceType = useDeviceType();

    const surfaceHidden = deviceType === 'phone' || sidebarCollapsed;
    if (realtimeStatus === 'disconnected' || !surfaceHidden) return null;
    return (
        <View pointerEvents="none" style={styles.wrap} accessibilityLabel="Sage voice overlay">
            <View style={styles.box}>
                <Text style={styles.title}>Sage</Text>
                <VoiceWaveform />
            </View>
        </View>
    );
});

const styles = StyleSheet.create((theme) => ({
    wrap: {
        position: 'absolute',
        top: theme.spacing.xl,
        left: 0,
        right: 0,
        alignItems: 'center',
        zIndex: 40,
    },
    box: {
        backgroundColor: theme.colors.surfaceHigh,
        borderColor: theme.colors.voice.glow,
        borderWidth: 1,
        borderRadius: theme.radius.lg,
        paddingHorizontal: theme.spacing.lg,
        paddingVertical: theme.spacing.md,
        alignItems: 'center',
        gap: theme.spacing.xs,
        ...theme.elevation.medium,
    },
    title: {
        color: theme.colors.voice.pulse,
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.sansSemibold,
        letterSpacing: 0.6,
        textTransform: 'uppercase',
    },
}));
