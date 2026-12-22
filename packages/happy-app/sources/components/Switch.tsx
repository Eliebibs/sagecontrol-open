import * as React from 'react';
import { Platform, Pressable, Switch as RNSwitch, SwitchProps, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';
import { moveTiming } from '@/orbit/motion';
import { Deferred } from './Deferred';

const TRACK_W = 36;
const TRACK_H = 20;
const INSET = 2;
const THUMB = TRACK_H - INSET * 2;

function WebSwitch({ value, onValueChange, disabled }: SwitchProps) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const on = !!value;
    const x = useSharedValue(on ? 1 : 0);
    React.useEffect(() => { x.value = withTiming(on ? 1 : 0, moveTiming()); }, [on]);
    const thumb = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * (TRACK_W - THUMB - INSET * 2) }] }));
    return (
        <Pressable
            role="switch"
            accessibilityRole="switch"
            accessibilityState={{ checked: on, disabled: !!disabled }}
            disabled={disabled}
            onPress={() => onValueChange?.(!on)}
            style={{
                width: TRACK_W,
                height: TRACK_H,
                borderRadius: theme.orbit.radius.round,
                padding: INSET,
                backgroundColor: on ? c.core : c.raisedHigh,
                opacity: disabled ? 0.4 : 1,
                cursor: disabled ? 'default' : 'pointer',
                transitionProperty: 'background-color',
                transitionDuration: `${theme.orbit.motion.duration.move}ms`,
                transitionTimingFunction: theme.orbit.motion.easing.move,
            } as object}
        >
            <Animated.View
                style={[{
                    width: THUMB,
                    height: THUMB,
                    borderRadius: theme.orbit.radius.round,
                    backgroundColor: on ? c.onCore : c.inkSoft,
                }, thumb]}
            />
        </Pressable>
    );
}

export const Switch = (props: SwitchProps) => {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    if (Platform.OS === 'web') return <View><WebSwitch {...props} /></View>;
    return (
        <Deferred enabled={Platform.OS === 'android'}>
            <RNSwitch
                {...props}
                trackColor={{ false: c.raisedHigh, true: c.core }}
                ios_backgroundColor={c.raisedHigh}
                thumbColor={c.onCore}
            />
        </Deferred>
    );
};
