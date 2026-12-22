import * as React from 'react';
import { Platform, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitIcon, OrbitKbd, OrbitPressable, OrbitText, type OrbitIconName, type OrbitTone } from '@/orbit';
import type { HapticKind } from '@/orbit';

export function MenuItem({ icon, label, hint, kbd, selected, tone = 'ink', disabled, onPress, haptic }: {
    icon?: OrbitIconName;
    label: string;
    hint?: string;
    kbd?: string;
    selected?: boolean;
    tone?: OrbitTone;
    disabled?: boolean;
    onPress?: () => void;
    haptic?: HapticKind | false;
}) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const phone = Platform.OS !== 'web';
    return (
        <OrbitPressable
            onPress={onPress}
            disabled={disabled}
            hover
            hoverColor={theme.orbit.colors.raisedHigh}
            haptic={haptic}
            accessibilityLabel={label}
            style={{
                minHeight: phone ? theme.orbit.size.touch : theme.orbit.size.rowDesktop,
                flexDirection: 'row',
                alignItems: 'center',
                gap: s[2],
                paddingHorizontal: s[3],
                borderRadius: theme.orbit.radius.control,
                backgroundColor: selected ? theme.orbit.colors.coreMuted : 'transparent',
            }}
        >
            {icon ? <OrbitIcon name={icon} size={theme.orbit.size.iconSmall} tone={selected ? 'core' : tone === 'ink' ? 'soft' : tone} /> : null}
            <View style={{ flex: 1, minWidth: 0 }}>
                <OrbitText variant="label" weight={selected ? 'semibold' : 'regular'} tone={selected ? 'core' : tone} numberOfLines={1}>{label}</OrbitText>
            </View>
            {hint ? <OrbitText variant="label" tone="faint" numberOfLines={1}>{hint}</OrbitText> : null}
            {kbd && Platform.OS === 'web' ? <OrbitKbd>{kbd}</OrbitKbd> : null}
            {selected ? <OrbitIcon name="check" size={theme.orbit.size.iconSmall} tone="core" /> : null}
        </OrbitPressable>
    );
}

export function MenuSection({ title, children }: { title?: string; children: React.ReactNode }) {
    const { theme } = useUnistyles();
    return (
        <View style={{ gap: theme.orbit.space[1] / 2 }}>
            {title ? (
                <View style={{ paddingHorizontal: theme.orbit.space[3], paddingTop: theme.orbit.space[2], paddingBottom: theme.orbit.space[1] }}>
                    <OrbitText variant="micro" tone="faint" weight="semibold" uppercase>{title}</OrbitText>
                </View>
            ) : null}
            {children}
        </View>
    );
}

export function MenuDivider() {
    const { theme } = useUnistyles();
    return <View style={{ height: 1, marginVertical: theme.orbit.space[1], backgroundColor: theme.orbit.colors.hairline }} />;
}
