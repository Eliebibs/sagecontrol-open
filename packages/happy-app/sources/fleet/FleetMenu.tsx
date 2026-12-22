import * as React from 'react';
import { View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { OrbitIcon, OrbitPopover, OrbitPressable, OrbitText, type OrbitIconName, type OrbitTone } from '@/orbit';

export interface FleetMenuItem {
    key: string;
    label: string;
    icon?: OrbitIconName;
    tone?: OrbitTone;
    onPress: () => void;
}

export function FleetMenu({ anchor, visible, onClose, items }: {
    anchor: React.RefObject<View | null>;
    visible: boolean;
    onClose: () => void;
    items: FleetMenuItem[];
}) {
    const { theme } = useUnistyles();
    return (
        <OrbitPopover anchor={anchor} visible={visible} onClose={onClose} placement="bottom-start">
            {items.map((item) => (
                <OrbitPressable
                    key={item.key}
                    hover
                    hoverColor={theme.orbit.colors.raisedHigh}
                    accessibilityLabel={item.label}
                    onPress={() => { onClose(); item.onPress(); }}
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: theme.orbit.space[2],
                        minHeight: 32,
                        paddingHorizontal: theme.orbit.space[3],
                        borderRadius: theme.orbit.radius.chip,
                    }}
                >
                    {item.icon ? <OrbitIcon name={item.icon} size={theme.orbit.size.iconSmall} tone={item.tone ?? 'soft'} /> : null}
                    <OrbitText variant="label" tone={item.tone ?? 'ink'} numberOfLines={1}>{item.label}</OrbitText>
                </OrbitPressable>
            ))}
        </OrbitPopover>
    );
}
