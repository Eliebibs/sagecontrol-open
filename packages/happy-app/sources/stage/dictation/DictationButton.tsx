import * as React from 'react';
import { Platform, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitIcon, OrbitPressable, useBreathe } from '@/orbit';
import { getDeviceType } from '@/utils/responsive';

export const DICTATION_BUTTON_ICON = 20;
const RING = 4;

export function DictationButton({ active, disabled, onPress, accessibilityLabel }: {
    active: boolean;
    disabled?: boolean;
    onPress: () => void;
    accessibilityLabel: string;
}) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const phone = Platform.OS !== 'web' && getDeviceType() === 'phone';
    const box = phone ? 40 : 36;
    const breathe = useBreathe(active);
    const slop = Platform.OS === 'web' ? 0 : Math.max(0, Math.ceil((theme.orbit.size.touch - box) / 2));

    return (
        <View style={{ width: box, height: box, alignItems: 'center', justifyContent: 'center' }}>
            {active ? (
                <Animated.View
                    pointerEvents="none"
                    style={[{
                        position: 'absolute',
                        top: -RING, left: -RING, right: -RING, bottom: -RING,
                        borderRadius: theme.orbit.radius.round,
                        backgroundColor: c.coreGlow,
                    }, breathe]}
                />
            ) : null}
            <OrbitPressable
                onPress={onPress}
                disabled={disabled}
                haptic={false}
                hover={!active}
                hoverColor={c.raisedHigh}
                hitSlop={slop ? { top: slop, bottom: slop, left: slop, right: slop } : undefined}
                accessibilityLabel={accessibilityLabel}
                style={{
                    width: box,
                    height: box,
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: theme.orbit.radius.round,
                    borderWidth: 1,
                    borderColor: active ? c.core : c.hairline,
                    backgroundColor: active ? c.core : c.raised,
                }}
            >
                <OrbitIcon name="mic" size={DICTATION_BUTTON_ICON} tone={active ? 'onCore' : 'soft'} />
            </OrbitPressable>
        </View>
    );
}
