import * as React from 'react';
import { View, Animated, Text } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { Ionicons } from '@expo/vector-icons';
import { Typography } from '@/constants/Typography';
import { useRealtimeStatus, useRealtimeMode } from '@/sync/storage';
import { readBars } from '@/realtime/voiceAudioTap';
import { smooth } from '@/realtime/voiceVisualState';

const BARS_PER_GROUP = 7;
const BAR_WIDTH = 2.5;
const BAR_GAP = 2;
const MAX_BAR_HEIGHT = 20;
const MIN_SCALE = 0.12;

type Probe = { running: boolean; frames: number; maxAmp: number };

function setProbe(update: Partial<Probe>) {
    if (typeof window === 'undefined') return;
    const w = window as any;
    w.__voiceWaveform = { ...(w.__voiceWaveform ?? { running: false, frames: 0, maxAmp: 0 }), ...update };
}

const stylesheet = StyleSheet.create((theme) => ({
    container: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.spacing.md,
        height: 32,
        paddingHorizontal: theme.spacing.md,
    },
    group: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: BAR_GAP,
        height: MAX_BAR_HEIGHT,
    },
    label: {
        fontSize: theme.typography.size.small,
        color: theme.colors.textSecondary,
        ...Typography.default(),
    },
    bar: {
        width: BAR_WIDTH,
        height: MAX_BAR_HEIGHT,
        borderRadius: BAR_WIDTH,
    },
}));

interface BarGroupProps {
    values: Animated.Value[];
    color: string;
    opacity: number;
}

const BarGroup = React.memo(({ values, color, opacity }: BarGroupProps) => {
    const styles = stylesheet;
    return (
        <View style={[styles.group, { opacity }]}>
            {values.map((v, i) => (
                <Animated.View
                    key={i}
                    style={[
                        styles.bar,
                        { backgroundColor: color, transform: [{ scaleY: v }] },
                    ]}
                />
            ))}
        </View>
    );
});

export const VoiceWaveform = React.memo(() => {
    const styles = stylesheet;
    const { theme } = useUnistyles();
    const status = useRealtimeStatus();
    const mode = useRealtimeMode();

    const agentBars = React.useRef(
        Array.from({ length: BARS_PER_GROUP }, () => new Animated.Value(MIN_SCALE)),
    ).current;
    const userBars = React.useRef(
        Array.from({ length: BARS_PER_GROUP }, () => new Animated.Value(MIN_SCALE)),
    ).current;
    const agentSmoothed = React.useRef<number[]>(new Array(BARS_PER_GROUP).fill(MIN_SCALE)).current;
    const userSmoothed = React.useRef<number[]>(new Array(BARS_PER_GROUP).fill(MIN_SCALE)).current;

    React.useEffect(() => {
        let raf = 0;
        let frames = 0;
        setProbe({ running: true, frames: 0 });

        const tick = () => {
            const bars = readBars(BARS_PER_GROUP);
            let frameMax = 0;

            for (let i = 0; i < BARS_PER_GROUP; i++) {
                const agentTarget = MIN_SCALE + (bars.agent[i] ?? 0) * (1 - MIN_SCALE);
                const userTarget = MIN_SCALE + (bars.user[i] ?? 0) * (1 - MIN_SCALE);
                agentSmoothed[i] = smooth(agentSmoothed[i], agentTarget);
                userSmoothed[i] = smooth(userSmoothed[i], userTarget);
                agentBars[i].setValue(agentSmoothed[i]);
                userBars[i].setValue(userSmoothed[i]);
                frameMax = Math.max(frameMax, bars.agent[i] ?? 0, bars.user[i] ?? 0);
            }

            frames += 1;
            setProbe({ frames, maxAmp: frameMax });
            raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);

        return () => {
            cancelAnimationFrame(raf);
            setProbe({ running: false });
        };
    }, [agentBars, userBars, agentSmoothed, userSmoothed]);

    const agentOpacity = mode === 'agent-speaking' ? 1 : 0.45;
    const userOpacity = mode === 'user-speaking' ? 1 : 0.45;

    return (
        <View style={styles.container} accessibilityLabel="Voice waveform">
            <Ionicons name="sparkles" size={12} color={theme.colors.voice.agentWave} />
            <BarGroup values={agentBars} color={theme.colors.voice.agentWave} opacity={agentOpacity} />
            <Text style={styles.label}>·</Text>
            <BarGroup values={userBars} color={theme.colors.voice.userWave} opacity={userOpacity} />
            <Ionicons name="mic" size={12} color={theme.colors.voice.userWave} />
        </View>
    );
});
