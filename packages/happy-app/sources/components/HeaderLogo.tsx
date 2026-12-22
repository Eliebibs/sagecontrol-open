import * as React from 'react';
import { View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

export const HeaderLogo = React.memo(() => {
    const { theme } = useUnistyles();
    return (
        <View style={{
            width: 32,
            height: 32,
            alignItems: 'center',
            justifyContent: 'center',
        }}>
            <View style={{
                width: 22,
                height: 22,
                borderRadius: 11,
                borderWidth: 1.75,
                borderColor: theme.colors.header.tint,
                alignItems: 'center',
                justifyContent: 'center',
            }}>
                <View style={{
                    width: 7,
                    height: 7,
                    borderRadius: 3.5,
                    backgroundColor: theme.colors.accent,
                }} />
            </View>
        </View>
    );
});
