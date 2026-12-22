import * as React from 'react';
import Svg, { G, Line, Rect, Text as SvgText } from 'react-native-svg';
import { useUnistyles } from 'react-native-unistyles';

import type { ChartBlock } from '@/components/markdown/sageUiBlock';
import { View } from 'react-native';
import { ChartCard, ColumnHits, seriesColor } from './ChartCard';
import { extentWithZero, formatValue, labelIndices, niceTicks, stackedExtent, yScale } from './scale';

const PLOT_HEIGHT = 170;
const AXIS_WIDTH = 40;
const X_LABEL_HEIGHT = 20;
const GAP = 2;
const BAR_RADIUS = 4;

export function BarChart({ block }: { block: ChartBlock }) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const [active, setActive] = React.useState<number | null>(null);
    const { x, series, unit, stacked } = block;
    const names = series.map((s) => s.name);

    const extent = React.useMemo(() => {
        const base = stacked && series.length > 1 ? stackedExtent(series.map((s) => s.data)) : extentWithZero(series.flatMap((s) => s.data));
        return niceTicks(base, 4);
    }, [series, stacked]);

    const readout = active === null ? undefined
        : `${x[active]} · ${series.map((s) => `${s.name ? `${s.name} ` : ''}${formatValue(s.data[active], unit)}`).join(' · ')}`;

    return (
        <ChartCard title={block.title} series={names} readout={readout} accessibilityLabel={describe(block)}>
            {(width) => {
                const plotLeft = AXIS_WIDTH;
                const plotRight = width;
                const plotTop = o.space[2];
                const plotBottom = PLOT_HEIGHT - X_LABEL_HEIGHT;
                const y = yScale(extent.extent, plotTop, plotBottom);
                const zeroY = y(0);
                const n = x.length;
                const slot = (plotRight - plotLeft) / Math.max(1, n);
                const groupPad = Math.min(slot * 0.2, 12);
                const groupWidth = Math.max(2, slot - groupPad * 2);
                const perBar = stacked ? groupWidth : Math.max(2, (groupWidth - GAP * (series.length - 1)) / series.length);
                const labels = labelIndices(n, Math.max(2, Math.floor((plotRight - plotLeft) / 44)));
                const fontSize = o.type.micro.size;

                return (
                    <View style={{ width, height: PLOT_HEIGHT }}>
                    <Svg width={width} height={PLOT_HEIGHT}>
                        {extent.ticks.map((t) => (
                            <G key={`t-${t}`}>
                                <Line x1={plotLeft} x2={plotRight} y1={y(t)} y2={y(t)} stroke={t === 0 ? o.colors.chartAxis : o.colors.chartGrid} strokeWidth={1} />
                                <SvgText x={plotLeft - 6} y={y(t) + fontSize / 3} fontSize={fontSize} fontFamily={o.type.family.sans} fill={o.colors.inkFaint} textAnchor="end">
                                    {formatValue(t, unit)}
                                </SvgText>
                            </G>
                        ))}
                        {x.map((label, i) => {
                            const gx = plotLeft + i * slot + groupPad;
                            const isActive = active === i;
                            let posStack = 0;
                            let negStack = 0;
                            return (
                                <G key={`c-${i}`}>
                                    {series.map((s, si) => {
                                        const v = s.data[i];
                                        let top: number;
                                        let bottom: number;
                                        if (stacked && series.length > 1) {
                                            if (v >= 0) { top = y(posStack + v); bottom = y(posStack); posStack += v; }
                                            else { top = y(negStack); bottom = y(negStack + v); negStack += v; }
                                        } else {
                                            top = Math.min(y(v), zeroY);
                                            bottom = Math.max(y(v), zeroY);
                                        }
                                        const h = Math.max(0, bottom - top - (stacked ? GAP : 0));
                                        const bx = stacked ? gx : gx + si * (perBar + GAP);
                                        return (
                                            <Rect
                                                key={`b-${si}`}
                                                x={bx}
                                                y={top}
                                                width={perBar}
                                                height={h}
                                                rx={Math.min(BAR_RADIUS, perBar / 2)}
                                                fill={seriesColor(o.colors.chartSeries, si)}
                                                opacity={active === null || isActive ? 1 : 0.45}
                                            />
                                        );
                                    })}
                                    {isActive ? <Rect x={plotLeft + i * slot} y={plotTop} width={slot} height={plotBottom - plotTop} fill={o.colors.coreMuted} /> : null}
                                    {labels.includes(i) ? (
                                        <SvgText x={plotLeft + i * slot + slot / 2} y={PLOT_HEIGHT - 4} fontSize={fontSize} fontFamily={o.type.family.sans} fill={o.colors.inkFaint} textAnchor="middle">
                                            {label.length > 9 ? `${label.slice(0, 8)}…` : label}
                                        </SvgText>
                                    ) : null}
                                </G>
                            );
                        })}
                    </Svg>
                    <ColumnHits left={plotLeft} top={plotTop} width={plotRight - plotLeft} height={plotBottom - plotTop} active={active} onActivate={setActive}
                        labels={x.map((label, i) => `${label}: ${series.map((s) => `${s.name} ${formatValue(s.data[i], unit)}`).join(', ')}`)} />
                    </View>
                );
            }}
        </ChartCard>
    );
}

export function describe(block: ChartBlock): string {
    const head = block.title ? `${block.title}: ` : '';
    return `${head}${block.type} chart, ${block.series.length} series over ${block.x.length} points`;
}
