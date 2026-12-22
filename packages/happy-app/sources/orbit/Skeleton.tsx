import * as React from 'react';
import { View, type DimensionValue } from 'react-native';
import Animated, {
    cancelAnimation, Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming,
} from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';
import { useReducedMotion } from './motion';
import { OrbitText } from './Text';

const SWEEP_MS = 1600;

function Bar({ width, height, radius, style }: { width: DimensionValue; height: number; radius?: number; style?: object }) {
    const { theme } = useUnistyles();
    const reduced = useReducedMotion();
    const [w, setW] = React.useState(0);
    const p = useSharedValue(0);
    React.useEffect(() => {
        cancelAnimation(p);
        p.value = 0;
        if (reduced) return;
        p.value = withRepeat(withTiming(1, { duration: SWEEP_MS, easing: Easing.linear }), -1, false);
        return () => cancelAnimation(p);
    }, [reduced]);
    const band = Math.max(24, Math.round(w * 0.5));
    const sweep = useAnimatedStyle(() => ({ transform: [{ translateX: -band + p.value * (w + band) }] }));
    return (
        <View
            onLayout={(e) => setW(e.nativeEvent.layout.width)}
            style={[{ width, height, borderRadius: radius ?? theme.orbit.radius.control, overflow: 'hidden', backgroundColor: theme.orbit.colors.skeleton }, style]}
        >
            {!reduced && w > 0 ? (
                <Animated.View
                    pointerEvents="none"
                    style={[{ position: 'absolute', top: 0, bottom: 0, width: band, backgroundColor: theme.orbit.colors.skeletonHighlight, opacity: 0.7 }, sweep]}
                />
            ) : null}
        </View>
    );
}

export function SkeletonBlock({ width = '100%', height = 56 }: { width?: DimensionValue; height?: number }) {
    const { theme } = useUnistyles();
    return <Bar width={width} height={height} radius={theme.orbit.radius.card} />;
}

export function SkeletonRow({ titleWidth = '55%', height = 44 }: { titleWidth?: DimensionValue; height?: number }) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const glyph = theme.orbit.size.glyph;
    return (
        <View style={{ height, flexDirection: 'row', alignItems: 'center', gap: s[3], paddingHorizontal: s[3] }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={{ width: glyph + 8, alignItems: 'center' }}>
                <Bar width={glyph + 2} height={glyph + 2} radius={theme.orbit.radius.round} />
            </View>
            <View style={{ flex: 1, gap: s[1] }}>
                <Bar width={titleWidth} height={10} radius={5} />
                <Bar width="30%" height={8} radius={4} />
            </View>
        </View>
    );
}

const WIDTHS = ['62%', '48%', '70%', '54%', '66%', '44%'] as const;

export function SkeletonFleet({ label, rows = 6 }: { label: string; rows?: number }) {
    const { theme } = useUnistyles();
    return (
        <View testID="fleet-skeleton" accessibilityLabel={label} style={{ paddingTop: theme.orbit.space[2] }}>
            <View style={{ paddingHorizontal: theme.orbit.space[3], paddingBottom: theme.orbit.space[1] }}>
                <OrbitText variant="micro" tone="faint" uppercase weight="semibold">{label}</OrbitText>
            </View>
            {Array.from({ length: rows }, (_, i) => <SkeletonRow key={i} titleWidth={WIDTHS[i % WIDTHS.length]} />)}
        </View>
    );
}

export function PendingGlyph({ size }: { size?: number }) {
    const { theme } = useUnistyles();
    const s = size ?? theme.orbit.size.glyph;
    return <View style={{ width: s, height: s, borderRadius: theme.orbit.radius.round, borderWidth: 1.5, borderColor: theme.orbit.colors.inkFaint, opacity: 0.6 }} />;
}
