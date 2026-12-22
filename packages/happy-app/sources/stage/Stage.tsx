import * as React from 'react';
import { View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { DecisionBanner } from './DecisionBanner';
import { SpaceStrip } from './SpaceStrip';

export function Stage({ children }: { children: React.ReactNode }) {
    const { theme } = useUnistyles();
    return (
        <View style={{ flex: 1, minWidth: 0, minHeight: 0, overflow: 'hidden', backgroundColor: theme.orbit.colors.space }}>
            <SpaceStrip />
            <DecisionBanner />
            <View style={{ flex: 1, minWidth: 0, minHeight: 0 }}>{children}</View>
        </View>
    );
}
