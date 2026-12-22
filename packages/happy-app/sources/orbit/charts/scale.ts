export interface Extent { min: number; max: number }

export function extentWithZero(values: number[]): Extent {
    let min = 0;
    let max = 0;
    for (const v of values) {
        if (v < min) min = v;
        if (v > max) max = v;
    }
    if (min === max) return min === 0 ? { min: 0, max: 1 } : { min: Math.min(0, min), max: Math.max(0, max) };
    return { min, max };
}

export function stackedExtent(series: readonly (readonly number[])[]): Extent {
    const n = series[0]?.length ?? 0;
    const totals: number[] = [];
    for (let i = 0; i < n; i++) {
        let pos = 0;
        let neg = 0;
        for (const s of series) {
            const v = s[i] ?? 0;
            if (v >= 0) pos += v; else neg += v;
        }
        totals.push(pos, neg);
    }
    return extentWithZero(totals);
}

export function niceTicks(extent: Extent, count = 4): { ticks: number[]; extent: Extent } {
    const span = extent.max - extent.min || 1;
    const rough = span / Math.max(1, count);
    const pow = Math.pow(10, Math.floor(Math.log10(rough)));
    const candidates = [1, 2, 2.5, 5, 10].map((m) => m * pow);
    const step = candidates.find((c) => c >= rough) ?? candidates[candidates.length - 1];
    const lo = Math.floor(extent.min / step) * step;
    const hi = Math.ceil(extent.max / step) * step;
    if (![span, step, lo, hi].every(Number.isFinite) || step <= 0) {
        return { ticks: [0, 1], extent: { min: 0, max: 1 } };
    }
    const ticks: number[] = [];
    const maxTicks = Math.max(2, count) * 3 + 2;
    for (let v = lo; v <= hi + step / 2 && ticks.length < maxTicks; v += step) ticks.push(round(v));
    return { ticks, extent: { min: lo, max: round(hi) } };
}

function round(v: number): number {
    return Math.abs(v) < 1e-9 ? 0 : Number(v.toPrecision(12));
}

export function compactNumber(v: number): string {
    const abs = Math.abs(v);
    const sign = v < 0 ? '−' : '';
    if (abs >= 1e9) return `${sign}${trim((abs / 1e9).toFixed(1))}B`;
    if (abs >= 1e6) return `${sign}${trim((abs / 1e6).toFixed(1))}M`;
    if (abs >= 1e3) return `${sign}${trim((abs / 1e3).toFixed(1))}k`;
    if (abs >= 100) return `${sign}${Math.round(abs)}`;
    if (abs >= 1) return `${sign}${trim(abs.toFixed(1))}`;
    if (abs === 0) return '0';
    return `${sign}${trim(abs.toFixed(2))}`;
}

function trim(s: string): string {
    return s.replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
}

export function formatValue(v: number, unit?: string): string {
    const n = compactNumber(v);
    if (!unit) return n;
    if (unit === '%') return `${n}%`;
    if (unit.length === 1 && !/[a-z0-9]/i.test(unit)) return v < 0 ? `−${unit}${n.slice(1)}` : `${unit}${n}`;
    return `${n}${unit.startsWith(' ') ? unit : ` ${unit}`}`;
}

export function yScale(extent: Extent, top: number, bottom: number): (v: number) => number {
    const span = extent.max - extent.min || 1;
    return (v) => bottom - ((v - extent.min) / span) * (bottom - top);
}

export function linePath(points: readonly { x: number; y: number }[]): string {
    if (points.length === 0) return '';
    return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
}

export function areaPath(points: readonly { x: number; y: number }[], baseline: number): string {
    if (points.length === 0) return '';
    const first = points[0];
    const last = points[points.length - 1];
    return `${linePath(points)} L${last.x.toFixed(2)} ${baseline.toFixed(2)} L${first.x.toFixed(2)} ${baseline.toFixed(2)} Z`;
}

export function pieSlices(values: readonly number[]): Array<{ index: number; start: number; end: number; fraction: number }> {
    const parts = values.map((v, index) => ({ index, v: v > 0 ? v : 0 }));
    const total = parts.reduce((s, p) => s + p.v, 0);
    if (total <= 0) return [];
    const out: Array<{ index: number; start: number; end: number; fraction: number }> = [];
    let angle = -Math.PI / 2;
    for (const p of parts) {
        if (p.v <= 0) continue;
        const fraction = p.v / total;
        const sweep = fraction * Math.PI * 2;
        out.push({ index: p.index, start: angle, end: angle + sweep, fraction });
        angle += sweep;
    }
    return out;
}

export function arcPath(cx: number, cy: number, rOuter: number, rInner: number, start: number, end: number): string {
    const sweep = Math.min(end - start, Math.PI * 2 - 1e-4);
    const e = start + sweep;
    const large = sweep > Math.PI ? 1 : 0;
    const p = (r: number, a: number) => `${(cx + r * Math.cos(a)).toFixed(2)} ${(cy + r * Math.sin(a)).toFixed(2)}`;
    return `M${p(rOuter, start)} A${rOuter} ${rOuter} 0 ${large} 1 ${p(rOuter, e)} L${p(rInner, e)} A${rInner} ${rInner} 0 ${large} 0 ${p(rInner, start)} Z`;
}

export function labelIndices(count: number, maxLabels: number): number[] {
    if (count <= maxLabels) return Array.from({ length: count }, (_, i) => i);
    const step = Math.ceil((count - 1) / Math.max(1, maxLabels - 1));
    const out: number[] = [];
    for (let i = 0; i < count; i += step) out.push(i);
    if (out[out.length - 1] !== count - 1) out.push(count - 1);
    return out;
}
