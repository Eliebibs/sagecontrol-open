import * as React from 'react';
import { Text, type StyleProp, type TextStyle } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

export type OrbitTextVariant = 'title' | 'head' | 'body' | 'label' | 'micro' | 'mono';
export type OrbitTone = 'ink' | 'soft' | 'faint' | 'core' | 'needsYou' | 'ready' | 'danger' | 'onCore';

export function useToneColor(): (tone: OrbitTone) => string {
    const { theme } = useUnistyles();
    const c = theme.orbit.colors;
    return React.useCallback((tone: OrbitTone) => {
        switch (tone) {
            case 'ink': return c.ink;
            case 'soft': return c.inkSoft;
            case 'faint': return c.inkFaint;
            case 'core': return c.core;
            case 'needsYou': return c.needsYou;
            case 'ready': return c.ready;
            case 'danger': return c.danger;
            case 'onCore': return c.onCore;
        }
    }, [c]);
}

export type OrbitTextProps = {
    variant?: OrbitTextVariant;
    tone?: OrbitTone;
    weight?: 'regular' | 'semibold';
    numberOfLines?: number;
    selectable?: boolean;
    uppercase?: boolean;
    style?: StyleProp<TextStyle>;
    children?: React.ReactNode;
};

export function OrbitText({
    variant = 'body', tone = 'ink', weight = 'regular', numberOfLines, selectable, uppercase, style, children,
}: OrbitTextProps) {
    const { theme } = useUnistyles();
    const toneColor = useToneColor();
    const t = theme.orbit.type;
    const spec = t[variant];
    const tracking = uppercase && variant !== 'micro' ? spec.tracking + 0.4 : spec.tracking;
    return (
        <Text
            numberOfLines={numberOfLines}
            selectable={selectable}
            style={[
                {
                    fontFamily: variant === 'mono' ? t.family.mono : t.family.sans,
                    fontSize: spec.size,
                    lineHeight: spec.lineHeight,
                    letterSpacing: tracking,
                    fontWeight: t.weight[weight],
                    color: toneColor(tone),
                },
                uppercase ? { textTransform: 'uppercase' } : null,
                style,
            ]}
        >
            {children}
        </Text>
    );
}
