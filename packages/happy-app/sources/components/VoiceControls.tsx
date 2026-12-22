import { useRealtimeStatus } from '@/sync/storage';
import * as React from 'react';
import { Text, View, Pressable, Animated, Easing, Platform } from 'react-native';
import { VoiceWaveform } from '@/components/VoiceWaveform';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { Ionicons } from '@expo/vector-icons';
import { Typography } from '@/constants/Typography';
import { useReducedMotion } from 'react-native-reanimated';
import { useVoiceControl } from '@/realtime/useVoiceControl';
import { hapticsLight } from './haptics';
import { t } from '@/text';

function useVoiceBreath(active: boolean): Animated.Value {
    const { theme } = useUnistyles();
    const breathMs = theme.motion.duration.breath;
    const bezier = theme.motion.bezier.inOut;
    const opacity = React.useRef(new Animated.Value(1)).current;

    const reducedMotion = useReducedMotion();
    React.useEffect(() => {
        if (!active || reducedMotion) {
            opacity.stopAnimation();
            opacity.setValue(1);
            return;
        }
        const easing = Easing.bezier(bezier[0], bezier[1], bezier[2], bezier[3]);
        const loop = Animated.loop(
            Animated.sequence([
                Animated.timing(opacity, {
                    toValue: 0.5,
                    duration: breathMs / 2,
                    easing,
                    useNativeDriver: Platform.OS !== 'web',
                }),
                Animated.timing(opacity, {
                    toValue: 1,
                    duration: breathMs / 2,
                    easing,
                    useNativeDriver: Platform.OS !== 'web',
                }),
            ]),
        );
        loop.start();
        return () => {
            loop.stop();
            opacity.setValue(1);
        };
    }, [active, breathMs, bezier, opacity, reducedMotion]);

    return opacity;
}

export function useWebTitle<T>(title: string): React.RefObject<T | null> {
    const ref = React.useRef<T | null>(null);
    React.useEffect(() => {
        if (Platform.OS !== 'web') return;
        const node = ref.current as unknown as { setAttribute?: (k: string, v: string) => void } | null;
        node?.setAttribute?.('title', title);
    }, [title]);
    return ref;
}

const pulseDataSet = (active: boolean) =>
    active ? ({ dataSet: { voicePulse: 'active' } } as any) : ({} as any);

const headerStyles = StyleSheet.create((theme) => ({
    button: {
        width: 30,
        height: 30,
        borderRadius: theme.radius.md,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.surface,
        borderWidth: 1,
        borderColor: theme.colors.divider,
    },
    buttonLive: {
        borderColor: theme.colors.voice.pulse,
        backgroundColor: theme.colors.voice.glow,
        shadowColor: theme.colors.voice.pulse,
        shadowOpacity: 0.8,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 0 },
    },
    buttonPressed: {
        backgroundColor: theme.colors.surfacePressed,
    },
}));

export const VoiceHeaderMicButton = React.memo(() => {
    const styles = headerStyles;
    const { theme } = useUnistyles();
    const voice = useVoiceControl();
    const breath = useVoiceBreath(voice.pulseActive);

    const iconColor = voice.isLive ? theme.colors.voice.pulse : theme.colors.header.tint;
    const tooltip = `${t('sidebar.voiceToggle')} · ${stateLabel(voice)} — ${t('sidebar.voiceToggleHint')}`;
    const titleRef = useWebTitle<React.ComponentRef<typeof Pressable>>(tooltip);

    return (
        <Pressable
            ref={titleRef}
            onPress={() => { hapticsLight(); voice.toggle(); }}
            hitSlop={8}
            accessibilityLabel="Voice header toggle"
            accessibilityHint={tooltip}
            accessibilityState={{ selected: voice.isConnected }}
        >
            {({ pressed }) => (
                <Animated.View
                    style={[
                        styles.button,
                        voice.isLive && styles.buttonLive,
                        pressed && styles.buttonPressed,
                        { opacity: voice.pulseActive ? breath : 1 },
                    ]}
                    {...pulseDataSet(voice.pulseActive)}
                >
                    <Ionicons
                        name={voice.isConnecting ? 'ellipsis-horizontal' : 'mic'}
                        size={16}
                        color={iconColor}
                    />
                </Animated.View>
            )}
        </Pressable>
    );
});

const rowStyles = StyleSheet.create((theme) => ({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 14,
        borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.colors.divider,
        gap: 10,
    },
    rowLive: {
        backgroundColor: theme.colors.voice.glow,
    },
    rowPressed: {
        backgroundColor: theme.colors.surfacePressed,
    },
    label: {
        fontSize: 14,
        fontWeight: '500',
        color: theme.colors.text,
        ...Typography.default(),
    },
    labelLive: {
        color: theme.colors.voice.pulse,
    },
    state: {
        marginLeft: 'auto',
        fontSize: theme.typography.size.footnote,
        color: theme.colors.textSecondary,
        ...Typography.default(),
    },
    stateLive: {
        color: theme.colors.voice.pulse,
    },
}));

function stateLabel(voice: ReturnType<typeof useVoiceControl>): string {
    if (voice.isConnecting) return t('sidebar.voiceConnecting');
    if (voice.isConnected) return t('sidebar.voiceOn');
    if (voice.isError) return t('sidebar.voiceError');
    return t('sidebar.voiceOff');
}

export const VoiceSidebarRow = React.memo(() => {
    const styles = rowStyles;
    const { theme } = useUnistyles();
    const voice = useVoiceControl();
    const breath = useVoiceBreath(voice.pulseActive);

    const iconColor = voice.isLive ? theme.colors.voice.pulse : theme.colors.text;

    return (
        <Pressable onPress={() => { hapticsLight(); voice.toggle(); }} accessibilityLabel="Voice agent row">
            {({ pressed }) => (
                <Animated.View
                    style={[
                        styles.row,
                        voice.isLive && styles.rowLive,
                        pressed && styles.rowPressed,
                        { opacity: voice.pulseActive ? breath : 1 },
                    ]}
                    {...pulseDataSet(voice.pulseActive)}
                >
                    <Ionicons
                        name={voice.isConnecting ? 'ellipsis-horizontal' : 'mic-outline'}
                        size={18}
                        color={iconColor}
                    />
                    <Text style={[styles.label, voice.isLive && styles.labelLive]}>{t('sidebar.voiceToggle')}</Text>
                    <Text style={[styles.state, voice.isLive && styles.stateLive]}>
                        {stateLabel(voice)}
                    </Text>
                </Animated.View>
            )}
        </Pressable>
    );
});

export const SidebarVoiceWave = React.memo(() => {
    const realtimeStatus = useRealtimeStatus();
    if (realtimeStatus === 'disconnected') return null;
    return (
        <View style={{ paddingHorizontal: 16, paddingVertical: 6, alignItems: 'center' }}>
            <VoiceWaveform />
        </View>
    );
});
