import * as React from 'react';
import { Text, TextStyle, StyleProp } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { Typography } from '@/constants/Typography';

export const Wordmark = React.memo(({ size = 34, style }: { size?: number, style?: StyleProp<TextStyle> }) => {
    const { theme } = useUnistyles();
    return (
        <Text
            style={[
                {
                    ...Typography.default('semiBold'),
                    fontSize: size,
                    lineHeight: size * 1.1,
                    letterSpacing: -size * 0.03,
                    color: theme.colors.text,
                },
                style,
            ]}
            allowFontScaling={false}
            numberOfLines={1}
        >
            sage<Text style={{ color: theme.colors.accent }}>Control</Text>
        </Text>
    );
});

Wordmark.displayName = 'Wordmark';
