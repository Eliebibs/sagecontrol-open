import * as React from 'react';
import { ActivityIndicator, StyleProp, ViewStyle } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

export type SpinnerSize = 'small' | 'large';

export const Spinner = React.memo(({
    size = 'small',
    color,
    style,
    accessibilityLabel,
}: {
    size?: SpinnerSize;
    color?: string;
    style?: StyleProp<ViewStyle>;
    accessibilityLabel?: string;
}) => {
    const { theme } = useUnistyles();
    return (
        <ActivityIndicator
            size={size}
            color={color ?? theme.colors.textSecondary}
            style={style}
            accessibilityLabel={accessibilityLabel}
        />
    );
});
