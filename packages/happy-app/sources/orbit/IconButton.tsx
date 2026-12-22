import * as React from 'react';
import { Platform } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import type { HapticKind } from './haptics';
import { OrbitIcon, type OrbitIconName } from './Icon';
import { OrbitPressable } from './Pressable';
import type { OrbitTone } from './Text';

const SIZE = { sm: 28, md: 32, lg: 36 } as const;

export function OrbitIconButton({ icon, size = 'md', tone = 'soft', active, onPress, disabled, haptic, accessibilityLabel }: {
    icon: OrbitIconName;
    size?: 'sm' | 'md' | 'lg';
    tone?: OrbitTone;
    active?: boolean;
    onPress?: () => void;
    disabled?: boolean;
    haptic?: HapticKind | false;
    accessibilityLabel: string;
}) {
    const { theme } = useUnistyles();
    const box = SIZE[size];
    const slop = Platform.OS === 'web' ? 0 : Math.max(0, Math.ceil((theme.orbit.size.touch - box) / 2));
    return (
        <OrbitPressable
            onPress={onPress}
            disabled={disabled}
            haptic={haptic}
            hover={!active}
            hitSlop={slop ? { top: slop, bottom: slop, left: slop, right: slop } : undefined}
            accessibilityLabel={accessibilityLabel}
            style={{
                width: box,
                height: box,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: theme.orbit.radius.control,
                backgroundColor: active ? theme.orbit.colors.coreMuted : 'transparent',
            }}
        >
            <OrbitIcon name={icon} tone={active ? 'core' : tone} />
        </OrbitPressable>
    );
}
