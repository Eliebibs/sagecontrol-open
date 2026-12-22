import * as React from 'react';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';
import { useUnistyles } from 'react-native-unistyles';

import type { ChartBlock } from '@/components/markdown/sageUiBlock';
import { View } from 'react-native';
import { ChartCard, ColumnHits, seriesColor } from './ChartCard';
import { describe } from './BarChart';
import { areaPath, extentWithZero, formatValue, labelIndices, linePath, niceTicks, stackedExtent, yScale } from './scale';

const PLOT_HEIGHT = 170;
const AXIS_WIDTH = 40;
const X_LABEL_HEIGHT = 20;
const LINE_WIDTH = 2;
const MARKER = 4;
const AREA_ALPHA = 0.22;

export function LineChart({ block }: { block: ChartBlock }) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const [active, setActive] = React.useState<number | null>(null);
    const { x, series, unit } = block;
    const area = block.type === 'area';
    const stacked = area && block.stacked === true && series.length > 1;
    const names = series.map((s) => s.name);

    const stackedData = React.useMemo(() => {
        if (!stacked) return series.map((s) => s.data);
        const acc = new Array<number>(x.length).fill(0);
        return series.map((s) => s.data.map((v, i) => (acc[i] += v)));
    }, [series, stacked, x.length]);

    const extent = React.useMemo(() => {
        const base = stacked ? stackedExtent(series.map((s) => s.data)) : extentWithZero(series.flatMap((s) => s.data));
        return niceTicks(base, 4);
    }, [series, stacked]);

    const readout = active === null ? undefined
        : `${x[active]} · ${series.map((s) => `${s.name ? `${s.name} ` : ''}${formatValue(s.data[active], unit)}`).join(' · ')}`;

    return (
        <ChartCard title={block.title} series={names} readout={readout} accessibilityLabel={describe(block)}>
            {(width) => {
                const plotLeft = AXIS_WIDTH;
                const plotRight = width - o.space[2];
                const plotTop = o.space[2];
                const plotBottom = PLOT_HEIGHT - X_LABEL_HEIGHT;
                const y = yScale(extent.extent, plotTop, plotBottom);
                const n = x.length;
                const step = n > 1 ? (plotRight - plotLeft) / (n - 1) : 0;
                const px = (i: number) => (n > 1 ? plotLeft + i * step : (plotLeft + plotRight) / 2);
                const labels = labelIndices(n, Math.max(2, Math.floor((plotRight - plotLeft) / 44)));
                const fontSize = o.type.micro.size;
                const baseline = y(Math.max(extent.extent.min, 0));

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
                        {area ? stackedData.map((data, si) => {
                            const pts = data.map((v, i) => ({ x: px(i), y: y(v) }));
                            const lower = stacked && si > 0 ? stackedData[si - 1].map((v, i) => ({ x: px(i), y: y(v) })) : null;
                            const d = lower
                                ? `${linePath(pts)} ${lower.slice().reverse().map((p) => `L${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ')} Z`
                                : areaPath(pts, baseline);
                            return <Path key={`a-${si}`} d={d} fill={seriesColor(o.colors.chartSeries, si)} opacity={AREA_ALPHA} />;
                        }) : null}
                        {stackedData.map((data, si) => (
                            <Path
                                key={`l-${si}`}
                                d={linePath(data.map((v, i) => ({ x: px(i), y: y(v) })))}
                                stroke={seriesColor(o.colors.chartSeries, si)}
                                strokeWidth={LINE_WIDTH}
                                strokeLinejoin="round"
                                strokeLinecap="round"
                                fill="none"
                            />
                        ))}
                        {active !== null ? (
                            <G>
                                <Line x1={px(active)} x2={px(active)} y1={plotTop} y2={plotBottom} stroke={o.colors.chartAxis} strokeWidth={1} strokeDasharray="3 3" />
                                {stackedData.map((data, si) => (
                                    <Circle key={`m-${si}`} cx={px(active)} cy={y(data[active])} r={MARKER} fill={seriesColor(o.colors.chartSeries, si)} stroke={o.colors.panel} strokeWidth={2} />
                                ))}
                            </G>
                        ) : null}
                        {x.map((label, i) => (
                            <G key={`c-${i}`}>
                                {labels.includes(i) ? (
                                    <SvgText x={px(i)} y={PLOT_HEIGHT - 4} fontSize={fontSize} fontFamily={o.type.family.sans} fill={o.colors.inkFaint} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}>
                                        {label.length > 9 ? `${label.slice(0, 8)}…` : label}
                                    </SvgText>
                                ) : null}
                            </G>
                        ))}
                    </Svg>
                    <ColumnHits left={n > 1 ? plotLeft - step / 2 : plotLeft} top={plotTop} width={n > 1 ? (plotRight - plotLeft) + step : plotRight - plotLeft} height={plotBottom - plotTop} active={active} onActivate={setActive}
                        labels={x.map((label, i) => `${label}: ${series.map((s) => `${s.name} ${formatValue(s.data[i], unit)}`).join(', ')}`)} />
                    </View>
                );
            }}
        </ChartCard>
    );
}
