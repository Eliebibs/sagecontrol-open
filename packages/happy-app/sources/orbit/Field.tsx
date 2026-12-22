import * as React from 'react';
import { Platform, TextInput, View } from 'react-native';
import Animated, { interpolateColor, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';
import { OrbitIcon, type OrbitIconName } from './Icon';
import { moveTiming } from './motion';

export function OrbitField({ leading, placeholder, value, onChangeText, onSubmitEditing, autoFocus, multiline, inputRef, accessibilityLabel, verbatim }: {
    leading?: OrbitIconName;
    placeholder?: string;
    value: string;
    onChangeText: (text: string) => void;
    onSubmitEditing?: () => void;
    autoFocus?: boolean;
    multiline?: boolean;
    inputRef?: React.Ref<TextInput>;
    accessibilityLabel?: string;
    verbatim?: boolean;
}) {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    const t = theme.orbit.type;
    const focus = useSharedValue(0);
    const border = useAnimatedStyle(() => ({
        borderColor: interpolateColor(focus.value, [0, 1], [c.hairline, c.core]),
    }), [c.hairline, c.core]);

    return (
        <Animated.View
            style={[{
                minHeight: 36,
                flexDirection: 'row',
                alignItems: multiline ? 'flex-start' : 'center',
                gap: theme.orbit.space[2],
                paddingHorizontal: theme.orbit.space[3],
                borderRadius: theme.orbit.radius.control,
                borderWidth: 1,
                backgroundColor: c.raised,
            }, border]}
        >
            {leading ? <View style={multiline ? { paddingTop: theme.orbit.space[2] } : null}><OrbitIcon name={leading} size={theme.orbit.size.iconSmall} tone="faint" /></View> : null}
            <TextInput
                ref={inputRef}
                autoCorrect={verbatim ? false : undefined}
                autoCapitalize={verbatim ? 'none' : undefined}
                value={value}
                onChangeText={onChangeText}
                onSubmitEditing={onSubmitEditing}
                autoFocus={autoFocus}
                multiline={multiline}
                placeholder={placeholder}
                placeholderTextColor={c.inkFaint}
                accessibilityLabel={accessibilityLabel ?? placeholder}
                selectionColor={c.core}
                onFocus={() => { focus.value = withTiming(1, moveTiming()); }}
                onBlur={() => { focus.value = withTiming(0, moveTiming()); }}
                style={[{
                    flex: 1,
                    paddingVertical: theme.orbit.space[2],
                    color: c.ink,
                    fontFamily: t.family.sans,
                    fontSize: t.body.size,
                    lineHeight: t.body.lineHeight,
                    minHeight: multiline ? t.body.lineHeight * 3 : undefined,
                }, Platform.OS === 'web' ? ({ outlineStyle: 'none', outlineWidth: 0 } as object) : null]}
            />
        </Animated.View>
    );
}
