import * as React from 'react';
import { View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { OrbitText } from './Text';

export function OrbitKbd({ children }: { children: string }) {
    const { theme } = useUnistyles();
    return (
        <View
            style={{
                height: 18,
                minWidth: 18,
                paddingHorizontal: theme.orbit.space[1],
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: theme.orbit.radius.chip,
                borderWidth: 1,
                borderColor: theme.orbit.colors.hairlineStrong,
                backgroundColor: theme.orbit.colors.raised,
            }}
        >
            <OrbitText variant="mono" tone="soft" numberOfLines={1} style={{ fontSize: theme.orbit.type.micro.size, lineHeight: theme.orbit.type.micro.lineHeight }}>
                {children}
            </OrbitText>
        </View>
    );
}
