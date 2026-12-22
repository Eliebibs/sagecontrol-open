import * as React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useUnistyles } from 'react-native-unistyles';

import type { MetricItem } from '@/components/markdown/sageUiBlock';
import { OrbitText } from '../Text';
import { seriesColor } from './ChartCard';
import { areaPath, linePath, yScale } from './scale';

const SPARK_HEIGHT = 28;
const SPARK_WIDTH = 96;

export function MetricTiles({ items }: { items: MetricItem[] }) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    return (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: o.space[2], marginVertical: o.space[2] }}>
            {items.map((item, i) => (
                <View
                    key={`${item.label}-${i}`}
                    accessibilityLabel={`${item.label} ${item.value}${item.delta ? `, ${item.delta}` : ''}`}
                    style={{
                        flexGrow: 1,
                        flexBasis: 150,
                        minWidth: 150,
                        padding: o.space[3],
                        gap: o.space[1],
                        borderRadius: o.radius.card,
                        backgroundColor: o.colors.panel,
                        borderWidth: 1,
                        borderColor: o.colors.hairline,
                    }}
                >
                    <OrbitText variant="micro" tone="soft" numberOfLines={1}>{item.label}</OrbitText>
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'baseline', columnGap: o.space[2] }}>
                        <OrbitText variant="title" weight="semibold" numberOfLines={1} style={{ flexShrink: 0 }}>{item.value}</OrbitText>
                        {item.delta ? (
                            <OrbitText variant="micro" weight="semibold" tone={item.tone === 'up' ? 'ready' : item.tone === 'down' ? 'danger' : 'soft'} numberOfLines={1} style={{ flexShrink: 1 }}>
                                {item.delta}
                            </OrbitText>
                        ) : null}
                    </View>
                    {item.trend && item.trend.length > 1 ? <Sparkline data={item.trend} color={seriesColor(o.colors.chartSeries, 0)} /> : null}
                </View>
            ))}
        </View>
    );
}

function Sparkline({ data, color }: { data: number[]; color: string }) {
    const d = React.useMemo(() => {
        const lo = Math.min(...data);
        const hi = Math.max(...data);
        const y = hi === lo ? () => SPARK_HEIGHT / 2 : yScale({ min: lo, max: hi }, 2, SPARK_HEIGHT - 2);
        const step = SPARK_WIDTH / (data.length - 1);
        const pts = data.map((v, i) => ({ x: i * step, y: y(v) }));
        return { line: linePath(pts), area: areaPath(pts, SPARK_HEIGHT) };
    }, [data]);
    return (
        <Svg width={SPARK_WIDTH} height={SPARK_HEIGHT}>
            <Path d={d.area} fill={color} opacity={0.18} />
            <Path d={d.line} stroke={color} strokeWidth={1.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
        </Svg>
    );
}
