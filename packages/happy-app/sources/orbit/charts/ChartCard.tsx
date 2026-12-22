import * as React from 'react';
import { Platform, Pressable, View, type LayoutChangeEvent } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitText } from '../Text';

export interface ChartCardProps {
    title?: string;
    series?: string[];
    readout?: string;
    accessibilityLabel: string;
    children: (width: number) => React.ReactNode;
}

export function ChartCard({ title, series, readout, accessibilityLabel, children }: ChartCardProps) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const [width, setWidth] = React.useState(0);
    const onLayout = React.useCallback((e: LayoutChangeEvent) => {
        const w = Math.round(e.nativeEvent.layout.width);
        setWidth((prev) => (prev === w ? prev : w));
    }, []);

    return (
        <View
            accessibilityRole="image"
            accessibilityLabel={accessibilityLabel}
            style={{
                marginVertical: o.space[2],
                padding: o.space[4],
                gap: o.space[3],
                borderRadius: o.radius.card,
                backgroundColor: o.colors.panel,
                borderWidth: 1,
                borderColor: o.colors.hairline,
            }}
        >
            {title ? <OrbitText variant="label" weight="semibold" numberOfLines={2}>{title}</OrbitText> : null}
            <View onLayout={onLayout} style={{ width: '100%' }}>
                {width > 0 ? children(width) : null}
            </View>
            {series && series.length > 1 ? <Legend names={series} /> : null}
            <OrbitText variant="micro" tone={readout ? 'ink' : 'faint'} numberOfLines={1} style={{ minHeight: o.type.micro.lineHeight }}>
                {readout ?? ''}
            </OrbitText>
        </View>
    );
}

export function Legend({ names }: { names: string[] }) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    return (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: o.space[3] }}>
            {names.map((name, i) => (
                <View key={`${name}-${i}`} style={{ flexDirection: 'row', alignItems: 'center', gap: o.space[1] + 2 }}>
                    <View style={{ width: 10, height: 10, borderRadius: o.radius.chip / 2, backgroundColor: seriesColor(o.colors.chartSeries, i) }} />
                    <OrbitText variant="micro" tone="soft" numberOfLines={1}>{name}</OrbitText>
                </View>
            ))}
        </View>
    );
}

export function seriesColor(palette: readonly string[], index: number): string {
    return palette[Math.min(index, palette.length - 1)];
}

export function ColumnHits({ left, top, width, height, labels, active, onActivate }: {
    left: number; top: number; width: number; height: number;
    labels: string[]; active: number | null; onActivate: (index: number | null) => void;
}) {
    return (
        <View pointerEvents="box-none" style={{ position: 'absolute', left, top, width, height, flexDirection: 'row' }}>
            {labels.map((label, i) => (
                <Pressable
                    key={`h-${i}`}
                    accessibilityRole="button"
                    accessibilityLabel={label}
                    accessibilityState={{ selected: active === i }}
                    onPress={() => onActivate(Platform.OS === 'web' ? i : active === i ? null : i)}
                    onHoverIn={() => onActivate(i)}
                    style={{ flex: 1, height: '100%' }}
                />
            ))}
        </View>
    );
}
