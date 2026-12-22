import React, { useEffect, useRef } from 'react';
import { View, Animated } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

interface VoiceBarsProps {
    isActive: boolean;
    color?: string;
    size?: 'small' | 'medium';
}

const GEOMETRY = {
    small: { width: 2, height: 12, gap: 1.5 },
    medium: { width: 3, height: 16, gap: 2 },
} as const;
const REST_SCALE = 0.3;

export const VoiceBars: React.FC<VoiceBarsProps> = ({
    isActive,
    color,
    size = 'small',
}) => {
    const { theme } = useUnistyles();
    const { duration } = theme.motion;
    const barColor = color ?? theme.colors.text;
    const bar1 = useRef(new Animated.Value(REST_SCALE)).current;
    const bar2 = useRef(new Animated.Value(0.5)).current;
    const bar3 = useRef(new Animated.Value(0.4)).current;

    useEffect(() => {
        if (isActive) {
            const animate = (bar: Animated.Value, delay: number) => {
                Animated.loop(
                    Animated.sequence([
                        Animated.delay(delay),
                        Animated.timing(bar, { toValue: 1, duration: duration.slow, useNativeDriver: true }),
                        Animated.timing(bar, { toValue: REST_SCALE, duration: duration.slow, useNativeDriver: true }),
                    ])
                ).start();
            };
            animate(bar1, 0);
            animate(bar2, duration.instant);
            animate(bar3, duration.fast);
        } else {
            bar1.stopAnimation();
            bar2.stopAnimation();
            bar3.stopAnimation();
            Animated.parallel([bar1, bar2, bar3].map((bar) =>
                Animated.timing(bar, { toValue: REST_SCALE, duration: duration.base, useNativeDriver: true }),
            )).start();
        }
    }, [isActive, bar1, bar2, bar3, duration.slow, duration.instant, duration.fast, duration.base]);

    const geo = GEOMETRY[size];
    const barStyle = {
        width: geo.width,
        height: geo.height,
        backgroundColor: barColor,
        borderRadius: geo.width,
        overflow: 'hidden' as const,
    };

    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: geo.gap, height: geo.height }}>
            <Animated.View style={[barStyle, { transform: [{ scaleY: bar1 }] }]} />
            <Animated.View style={[barStyle, { transform: [{ scaleY: bar2 }] }]} />
            <Animated.View style={[barStyle, { transform: [{ scaleY: bar3 }] }]} />
        </View>
    );
};
