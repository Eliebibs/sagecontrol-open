import * as React from 'react';
import { Platform, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import type { HapticKind } from './haptics';
import { OrbitPressable } from './Pressable';
import { OrbitText } from './Text';

export function OrbitRow({ leading, title, subtitle, trailing, onPress, onLongPress, selected, height, haptic }: {
    leading?: React.ReactNode;
    title: string;
    subtitle?: string;
    trailing?: React.ReactNode;
    onPress?: () => void;
    onLongPress?: () => void;
    selected?: boolean;
    height?: number;
    haptic?: HapticKind | false;
}) {
    const { theme } = useUnistyles();
    const isWeb = Platform.OS === 'web';
    const h = height ?? (isWeb ? theme.orbit.size.rowDesktop : theme.orbit.size.rowPhone);
    return (
        <OrbitPressable
            onPress={onPress}
            onLongPress={onLongPress}
            haptic={haptic}
            hover={!selected}
            accessibilityRole={onPress ? 'button' : undefined}
            style={{
                minHeight: h,
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.orbit.space[3],
                paddingHorizontal: theme.orbit.space[3],
                borderRadius: theme.orbit.radius.control,
                backgroundColor: selected ? theme.orbit.colors.raisedHigh : 'transparent',
            }}
        >
            {leading}
            <View style={{ flex: 1, minWidth: 0 }}>
                <OrbitText variant={isWeb ? 'label' : 'body'} weight="semibold" numberOfLines={1}>{title}</OrbitText>
                {subtitle ? <OrbitText variant="label" tone="soft" numberOfLines={1}>{subtitle}</OrbitText> : null}
            </View>
            {trailing}
        </OrbitPressable>
    );
}
