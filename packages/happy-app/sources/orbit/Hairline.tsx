import * as React from 'react';
import { StyleSheet, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

export function Hairline({ direction = 'h', inset = 0 }: { direction?: 'h' | 'v'; inset?: number }) {
    const { theme } = useUnistyles();
    const backgroundColor = theme.orbit.colors.hairline;
    const w = StyleSheet.hairlineWidth;
    return direction === 'h'
        ? <View style={{ height: w, alignSelf: 'stretch', marginHorizontal: inset, backgroundColor }} />
        : <View style={{ width: w, alignSelf: 'stretch', marginVertical: inset, backgroundColor }} />;
}
