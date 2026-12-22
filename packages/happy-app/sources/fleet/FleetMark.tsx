import * as React from 'react';
import { View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

export function FleetMark({ size = 16 }: { size?: number }) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const round = theme.orbit.radius.round;
    const core = Math.round(size * 0.375);
    const sat = Math.max(3, Math.round(size * 0.2));
    return (
        <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
            <View style={{ position: 'absolute', width: size, height: size, borderRadius: round, borderWidth: 1, borderColor: c.coreBright, opacity: 0.55 }} />
            <View style={{ width: core, height: core, borderRadius: round, backgroundColor: c.core }} />
            <View style={{ position: 'absolute', top: size * 0.14 - sat / 2, right: size * 0.14 - sat / 2, width: sat, height: sat, borderRadius: round, backgroundColor: c.coreBright }} />
        </View>
    );
}
