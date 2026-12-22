import * as React from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { SettingsView } from './SettingsView';

export const SettingsViewWrapper = React.memo(({
    topContentInset = 0,
    bottomContentInset = 0,
    onScroll,
}: {
    topContentInset?: number;
    bottomContentInset?: number;
    onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}) => {
    const { theme } = useUnistyles();
    return (
        <View style={{ flex: 1, backgroundColor: theme.orbit.colors.space }}>
            <SettingsView topContentInset={topContentInset} bottomContentInset={bottomContentInset} onScroll={onScroll} />
        </View>
    );
});
