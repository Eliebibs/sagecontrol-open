import * as React from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';
import { haptic } from './haptics';
import { OrbitIcon, type OrbitIconName } from './Icon';
import { moveTiming } from './motion';
import { OrbitPressable } from './Pressable';
import { OrbitText } from './Text';

type Box = { x: number; y: number; w: number; h: number };

export function OrbitSegmented<T extends string>({ options, value, onChange }: {
    options: { key: T; label: string; icon?: OrbitIconName }[];
    value: T;
    onChange: (key: T) => void;
}) {
    const { theme } = useUnistyles();
    const boxes = React.useRef<Partial<Record<T, Box>>>({});
    const x = useSharedValue(0);
    const y = useSharedValue(0);
    const w = useSharedValue(0);
    const h = useSharedValue(0);
    const placed = React.useRef(false);

    const place = React.useCallback((key: T) => {
        const b = boxes.current[key];
        if (!b) return;
        if (!placed.current) {
            x.value = b.x; y.value = b.y; w.value = b.w; h.value = b.h;
            placed.current = true;
            return;
        }
        x.value = withTiming(b.x, moveTiming());
        y.value = withTiming(b.y, moveTiming());
        w.value = withTiming(b.w, moveTiming());
        h.value = withTiming(b.h, moveTiming());
    }, []);

    React.useEffect(() => { place(value); }, [value]);

    const pill = useAnimatedStyle(() => ({
        width: w.value, height: h.value, top: y.value, transform: [{ translateX: x.value }], opacity: w.value > 0 ? 1 : 0,
    }));

    const pad = theme.orbit.space[1] / 2;
    return (
        <View
            style={{
                flexDirection: 'row',
                alignSelf: 'flex-start',
                padding: pad,
                borderRadius: theme.orbit.radius.control,
                backgroundColor: theme.orbit.colors.raised,
            }}
        >
            <Animated.View
                pointerEvents="none"
                style={[{ position: 'absolute', left: 0, borderRadius: theme.orbit.radius.control - pad, backgroundColor: theme.orbit.colors.panel }, pill]}
            />
            {options.map((o) => {
                const selected = o.key === value;
                return (
                    <View
                        key={o.key}
                        onLayout={(e: LayoutChangeEvent) => {
                            const { x: lx, y: ly, width, height } = e.nativeEvent.layout;
                            boxes.current[o.key] = { x: lx, y: ly, w: width, h: height };
                            if (o.key === value) place(o.key);
                        }}
                    >
                        <OrbitPressable
                            haptic={false}
                            accessibilityLabel={o.label}
                            onPress={() => { if (!selected) { haptic('selection'); onChange(o.key); } }}
                            style={{
                                height: 28,
                                paddingHorizontal: theme.orbit.space[3],
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: theme.orbit.space[1],
                            }}
                        >
                            {o.icon ? <OrbitIcon name={o.icon} size={theme.orbit.size.iconSmall} tone={selected ? 'ink' : 'soft'} /> : null}
                            <OrbitText variant="label" weight="semibold" tone={selected ? 'ink' : 'soft'} numberOfLines={1}>{o.label}</OrbitText>
                        </OrbitPressable>
                    </View>
                );
            })}
        </View>
    );
}
