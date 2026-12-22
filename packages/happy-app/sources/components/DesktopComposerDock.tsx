import * as React from 'react';
import { Platform, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

export function DesktopComposerDock({ children }: React.PropsWithChildren) {
    const { theme } = useUnistyles();
    if (Platform.OS !== 'web') return <>{children}</>;
    return (
        <View style={{ alignItems: 'center', paddingHorizontal: theme.orbit.space[3], paddingBottom: theme.orbit.space[4] }}>
            <View style={{ width: '100%', maxWidth: theme.orbit.size.stageMaxWidth, gap: theme.orbit.space[2] }}>{children}</View>
        </View>
    );
}
