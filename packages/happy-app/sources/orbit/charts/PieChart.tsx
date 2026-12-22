import * as React from 'react';
import { Pressable, View, type GestureResponderEvent } from 'react-native';
import Svg, { Path, Text as SvgText } from 'react-native-svg';
import { useUnistyles } from 'react-native-unistyles';

import type { ChartBlock } from '@/components/markdown/sageUiBlock';
import { OrbitText } from '../Text';
import { ChartCard, seriesColor } from './ChartCard';
import { describe } from './BarChart';
import { arcPath, formatValue, pieSlices } from './scale';

const SIZE = 168;
const THICKNESS = 26;

export function PieChart({ block }: { block: ChartBlock }) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const [active, setActive] = React.useState<number | null>(null);
    const values = block.series[0].data;
    const slices = React.useMemo(() => pieSlices(values), [values]);
    const total = values.reduce((s, v) => s + (v > 0 ? v : 0), 0);
    const centre = active === null
        ? { big: formatValue(total, block.unit), small: block.series[0].name || '' }
        : { big: formatValue(values[active], block.unit), small: `${block.x[active]} · ${Math.round((values[active] / total) * 100)}%` };

    return (
        <ChartCard title={block.title} accessibilityLabel={describe(block)}>
            {(width) => {
                const narrow = width < 360;
                const r = SIZE / 2;
                return (
                    <View style={{ flexDirection: narrow ? 'column' : 'row', alignItems: 'center', gap: o.space[4] }}>
                        <Pressable accessibilityRole="button" accessibilityLabel={block.title ?? block.series[0].name} onPress={(e) => setActive(sliceAt(e, slices, r))} style={{ width: SIZE, height: SIZE }}>
                        <Svg width={SIZE} height={SIZE}>
                            {slices.map((s) => {
                                const gap = total > 0 && slices.length > 1 ? (2 / (r - THICKNESS / 2)) : 0;
                                return (
                                    <Path
                                        key={`s-${s.index}`}
                                        d={arcPath(r, r, r, r - THICKNESS, s.start + gap / 2, s.end - gap / 2)}
                                        fill={seriesColor(o.colors.chartSeries, s.index)}
                                        opacity={active === null || active === s.index ? 1 : 0.45}
                                    />
                                );
                            })}
                            <SvgText x={r} y={r - 2} fontSize={o.type.head.size} fontFamily={o.type.family.sans} fontWeight="600" fill={o.colors.ink} textAnchor="middle">
                                {centre.big}
                            </SvgText>
                            <SvgText x={r} y={r + o.type.micro.size + 4} fontSize={o.type.micro.size} fontFamily={o.type.family.sans} fill={o.colors.inkSoft} textAnchor="middle">
                                {centre.small.length > 22 ? `${centre.small.slice(0, 21)}…` : centre.small}
                            </SvgText>
                        </Svg>
                        </Pressable>
                        <View style={{ flex: narrow ? undefined : 1, width: narrow ? '100%' : undefined, gap: o.space[1] + 2 }}>
                            {slices.map((s) => (
                                <View key={`l-${s.index}`} style={{ flexDirection: 'row', alignItems: 'center', gap: o.space[2] }}>
                                    <View style={{ width: 10, height: 10, borderRadius: o.radius.chip / 2, backgroundColor: seriesColor(o.colors.chartSeries, s.index) }} />
                                    <OrbitText variant="micro" tone={active === s.index ? 'ink' : 'soft'} numberOfLines={1} style={{ flex: 1, minWidth: 0 }}>{block.x[s.index]}</OrbitText>
                                    <OrbitText variant="micro" tone="soft">{Math.round(s.fraction * 100)}%</OrbitText>
                                    <OrbitText variant="label" tone="ink" style={{ minWidth: 56, textAlign: 'right', fontVariant: ['tabular-nums'] }}>{formatValue(values[s.index], block.unit)}</OrbitText>
                                </View>
                            ))}
                        </View>
                    </View>
                );
            }}
        </ChartCard>
    );
}

function sliceAt(e: GestureResponderEvent, slices: ReturnType<typeof pieSlices>, r: number): number | null {
    const ne = e.nativeEvent as { locationX?: number; locationY?: number; offsetX?: number; offsetY?: number };
    const x = (ne.locationX ?? ne.offsetX ?? r) - r;
    const y = (ne.locationY ?? ne.offsetY ?? r) - r;
    const dist = Math.hypot(x, y);
    if (dist > r || dist < r - THICKNESS - 6) return null;
    let a = Math.atan2(y, x);
    if (a < -Math.PI / 2) a += Math.PI * 2;
    const hit = slices.find((s) => a >= s.start && a < s.end);
    return hit ? hit.index : null;
}
