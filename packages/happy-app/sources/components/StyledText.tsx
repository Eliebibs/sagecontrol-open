import React from 'react';
import { Text as RNText, TextProps as RNTextProps } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { Typography } from '@/constants/Typography';
import type { Theme } from '@/theme';

export type TextVariant = keyof Theme['typography']['size'];
export type TextWeight = 'regular' | 'medium' | 'semibold';
export type TextColorToken = {
    [K in keyof Theme['colors']]: Theme['colors'][K] extends string ? K : never
}[keyof Theme['colors']];

interface StyledTextProps extends RNTextProps {
    /**
     * Whether to use the default typography. Set to false to skip default font.
     * Useful when you want to use a different typography style.
     */
    useDefaultTypography?: boolean;
    /**
     * Whether the text should be selectable. Defaults to false.
     */
    selectable?: boolean;
    variant?: TextVariant;
    weight?: TextWeight;
    mono?: boolean;
    color?: TextColorToken;
}

export const Text: React.FC<StyledTextProps> = ({
    style,
    useDefaultTypography = true,
    selectable = false,
    variant,
    weight,
    mono,
    color,
    ...props
}) => {
    const { theme } = useUnistyles();
    const usesTokens = variant !== undefined || weight !== undefined || mono !== undefined || color !== undefined;

    if (!usesTokens) {
        const defaultStyle = useDefaultTypography ? Typography.default() : {};
        return (
            <RNText
                style={[defaultStyle, style]}
                selectable={selectable}
                {...props}
            />
        );
    }

    const { family, size, lineHeight, tracking } = theme.typography;
    const fontFamily = mono
        ? (weight === 'semibold' ? family.monoSemibold : family.mono)
        : weight === 'semibold' ? family.sansSemibold
            : weight === 'medium' ? family.sansMedium : family.sans;
    const resolvedColor = color ? theme.colors[color] : undefined;

    return (
        <RNText
            style={[
                { fontFamily },
                variant ? {
                    fontSize: size[variant],
                    lineHeight: lineHeight[variant],
                    letterSpacing: tracking[variant],
                } : null,
                typeof resolvedColor === 'string' ? { color: resolvedColor } : null,
                style,
            ]}
            selectable={selectable}
            {...props}
        />
    );
};

// Export the original RNText as well, in case it's needed
export { Text as RNText } from 'react-native';
