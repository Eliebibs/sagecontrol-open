import * as React from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { useUnistyles } from 'react-native-unistyles';

export type GlassRadius = 'float' | 'sheet' | 'card';

export function useReduceTransparency(): boolean {
    const [reduce, setReduce] = React.useState(false);
    React.useEffect(() => {
        if (Platform.OS !== 'ios') return;
        let alive = true;
        AccessibilityInfo.isReduceTransparencyEnabled().then((v) => { if (alive) setReduce(v); }).catch(() => {});
        const sub = AccessibilityInfo.addEventListener('reduceTransparencyChanged', setReduce);
        return () => { alive = false; sub.remove(); };
    }, []);
    return reduce;
}

export function Glass({ radius = 'float', style, children, strong = false }: {
    radius?: GlassRadius;
    style?: StyleProp<ViewStyle>;
    children?: React.ReactNode;
    strong?: boolean;
}) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const reduce = useReduceTransparency();
    const base: ViewStyle = {
        borderRadius: theme.orbit.radius[radius],
        borderWidth: 1,
        borderColor: c.glassBorder,
        overflow: 'hidden',
    };

    if (reduce) {
        return <View style={[base, { backgroundColor: c.glassStrong }, style]}>{children}</View>;
    }
    if (Platform.OS === 'web') {
        const blur = { backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)' } as unknown as ViewStyle;
        return <View style={[base, blur, { backgroundColor: strong ? c.glassStrong : c.glass }, style]}>{children}</View>;
    }
    return (
        <View style={[base, style]}>
            <BlurView intensity={40} tint={theme.dark ? 'dark' : 'light'} style={StyleSheet.absoluteFill} />
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: strong ? c.glassStrong : c.glass }]} />
            {children}
        </View>
    );
}
