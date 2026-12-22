import * as React from 'react';
import { ActivityIndicator, Platform, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import type { HapticKind } from './haptics';
import { OrbitIcon, type OrbitIconName } from './Icon';
import { OrbitKbd } from './Kbd';
import { OrbitPressable } from './Pressable';
import { OrbitText, type OrbitTone } from './Text';

export type OrbitButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger';
export type OrbitButtonSize = 'sm' | 'md' | 'lg';

const HEIGHT = { sm: 28, md: 36, lg: 44 } as const;
const PAD = { sm: 10, md: 14, lg: 18 } as const;

export function OrbitButton({ variant = 'secondary', size = 'md', label, icon, loading, disabled, kbd, haptic, onPress, accessibilityLabel }: {
    variant?: OrbitButtonVariant;
    size?: OrbitButtonSize;
    label: string;
    icon?: OrbitIconName;
    loading?: boolean;
    disabled?: boolean;
    kbd?: string;
    haptic?: HapticKind | false;
    onPress?: () => void;
    accessibilityLabel?: string;
}) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const fill = { primary: c.core, secondary: c.raised, quiet: 'transparent', danger: c.dangerMuted }[variant];
    const tone: OrbitTone = { primary: 'onCore', secondary: 'ink', quiet: 'soft', danger: 'danger' }[variant] as OrbitTone;
    const spinner = { primary: c.onCore, secondary: c.ink, quiet: c.inkSoft, danger: c.danger }[variant];
    const hapticKind: HapticKind | false = haptic ?? (variant === 'primary' ? 'confirm' : variant === 'danger' ? 'refuse' : 'selection');
    const inactive = disabled || loading;

    return (
        <OrbitPressable
            onPress={onPress}
            haptic={hapticKind}
            disabled={inactive}
            hover={variant === 'quiet' || variant === 'secondary'}
            hoverColor={variant === 'secondary' ? c.raisedHigh : c.raised}
            accessibilityLabel={accessibilityLabel ?? label}
            style={{
                height: HEIGHT[size],
                paddingHorizontal: PAD[size],
                borderRadius: theme.orbit.radius.control,
                backgroundColor: fill,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                gap: theme.orbit.space[2],
            }}
        >
            {loading ? <ActivityIndicator size="small" color={spinner} /> : icon ? <OrbitIcon name={icon} size={theme.orbit.size.iconSmall} tone={tone} /> : null}
            <OrbitText variant={size === 'lg' ? 'body' : 'label'} weight="semibold" tone={tone} numberOfLines={1}>{label}</OrbitText>
            {kbd && Platform.OS === 'web' ? <View style={{ marginLeft: theme.orbit.space[1] }}><OrbitKbd>{kbd}</OrbitKbd></View> : null}
        </OrbitPressable>
    );
}
