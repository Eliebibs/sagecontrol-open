import * as React from 'react';
import { Platform, PressableStateCallbackType, StyleProp, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUnistyles } from 'react-native-unistyles';

import { PressableSurface, PressableSurfaceProps } from './PressableSurface';

type IoniconName = React.ComponentProps<typeof Ionicons>['name'];

export type IconButtonSize = 'sm' | 'md' | 'lg' | 'touch';
export type IconButtonTone = 'default' | 'accent' | 'danger';

export type IconButtonProps = Omit<PressableSurfaceProps, 'children' | 'style' | 'accessibilityLabel'> & {
    icon: IoniconName | ((state: { color: string; size: number }) => React.ReactNode);
    size?: IconButtonSize;
    accessibilityLabel: string;
    active?: boolean;
    tone?: IconButtonTone;
    style?: StyleProp<ViewStyle>;
};

const glyphSizeFor = (box: number) => Math.round(box * 0.55);

export const IconButton = React.memo(({
    icon,
    size = 'md',
    accessibilityLabel,
    active = false,
    tone = 'default',
    disabled,
    style,
    hitSlop,
    ...rest
}: IconButtonProps) => {
    const { theme } = useUnistyles();
    const box = theme.control.iconButton[size];
    const glyph = glyphSizeFor(box);

    const autoSlop = Platform.OS !== 'web' && box < theme.control.iconButton.touch
        ? Math.ceil((theme.control.iconButton.touch - box) / 2)
        : 0;

    const toneColor = tone === 'accent'
        ? theme.colors.accent
        : tone === 'danger' ? theme.colors.danger : null;

    const colorFor = (s: PressableStateCallbackType & { hovered?: boolean }) => {
        if (toneColor) return toneColor;
        return active || s.hovered || s.pressed ? theme.colors.text : theme.colors.textSecondary;
    };

    const boxStyle: ViewStyle = {
        width: box,
        height: box,
        borderRadius: theme.radius.md,
        alignItems: 'center',
        justifyContent: 'center',
    };

    return (
        <PressableSurface
            {...rest}
            {...(Platform.OS === 'web' ? ({ title: accessibilityLabel } as object) : null)}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel}
            accessibilityState={{ disabled: !!disabled, selected: active }}
            disabled={disabled}
            hitSlop={hitSlop ?? autoSlop}
            restColor={active ? theme.colors.surfacePressed : 'transparent'}
            style={[boxStyle, style]}
        >
            {(state: PressableStateCallbackType) => {
                const color = colorFor(state);
                return typeof icon === 'function'
                    ? icon({ color, size: glyph })
                    : <Ionicons name={icon} size={glyph} color={color} />;
            }}
        </PressableSurface>
    );
});
