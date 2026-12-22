import * as React from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { OrbitText } from '@/orbit/Text';

export function SectionHeader({
    title,
    count,
    style,
}: {
    title: string;
    count?: number;
    style?: StyleProp<ViewStyle>;
}) {
    const { theme } = useUnistyles();
    return (
        <View
            style={[{
                flexDirection: 'row',
                alignItems: 'baseline',
                gap: theme.orbit.space[2],
                paddingTop: theme.orbit.space[4],
                paddingBottom: theme.orbit.space[2],
            }, style]}
        >
            <OrbitText variant="micro" tone="soft" weight="semibold" uppercase numberOfLines={1}>{title}</OrbitText>
            {count !== undefined ? <OrbitText variant="micro" tone="faint" numberOfLines={1}>{String(count)}</OrbitText> : null}
        </View>
    );
}
