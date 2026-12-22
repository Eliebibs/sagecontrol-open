import * as React from 'react';
import { Ionicons } from '@expo/vector-icons';
import type { StyleProp, TextStyle } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { orbitIconMap, type OrbitIconName } from './icons';
import { useToneColor, type OrbitTone } from './Text';

export { orbitIconMap };
export type { OrbitIconName };

export function OrbitIcon({ name, size, tone = 'ink', style }: {
    name: OrbitIconName;
    size?: number;
    tone?: OrbitTone;
    style?: StyleProp<TextStyle>;
}) {
    const { theme } = useUnistyles();
    const toneColor = useToneColor();
    return <Ionicons name={orbitIconMap[name]} size={size ?? theme.orbit.size.icon} color={toneColor(tone)} style={style} />;
}
