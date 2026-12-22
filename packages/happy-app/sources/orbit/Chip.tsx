import * as React from 'react';
import { useUnistyles } from 'react-native-unistyles';
import { OrbitIcon, type OrbitIconName } from './Icon';
import { OrbitPressable } from './Pressable';
import { OrbitText } from './Text';

export function OrbitChip({ label, icon, active, onPress }: {
    label: string;
    icon?: OrbitIconName;
    active?: boolean;
    onPress?: () => void;
}) {
    const { theme } = useUnistyles();
    const tone = active ? 'core' : 'soft';
    return (
        <OrbitPressable
            onPress={onPress}
            hover={!active && !!onPress}
            hoverColor={theme.orbit.colors.raisedHigh}
            accessibilityLabel={label}
            style={{
                height: 24,
                paddingHorizontal: theme.orbit.space[2],
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.orbit.space[1],
                alignSelf: 'flex-start',
                borderRadius: theme.orbit.radius.chip,
                backgroundColor: active ? theme.orbit.colors.coreMuted : theme.orbit.colors.raised,
            }}
        >
            {icon ? <OrbitIcon name={icon} size={theme.orbit.size.iconSmall} tone={tone} /> : null}
            <OrbitText variant="label" weight="semibold" tone={tone} numberOfLines={1}>{label}</OrbitText>
        </OrbitPressable>
    );
}
