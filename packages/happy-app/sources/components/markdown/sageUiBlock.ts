const MAX_ROWS = 50;
const MAX_TEXT = 500;
const MAX_COPY_TEXT = 8000;

export type ChartType = 'bar' | 'line' | 'area' | 'pie';
export interface ChartSeries { name: string; data: number[] }

export interface ChartBlock {
    kind: 'chart';
    type: ChartType;
    title?: string;
    unit?: string;
    x: string[];
    series: ChartSeries[];
    stacked?: boolean;
}

export interface MetricItem {
    label: string;
    value: string;
    delta?: string;
    tone?: 'up' | 'down' | 'neutral';
    trend?: number[];
}

export type SageUiBlock =
    | ChartBlock
    | { kind: 'metric'; items: MetricItem[] }
    | { kind: 'card'; title: string; body?: string; accent?: 'default' | 'success' | 'warning' | 'danger' }
    | { kind: 'checklist'; title?: string; items: Array<{ label: string; done: boolean }> }
    | { kind: 'stat'; items: Array<{ label: string; value: string }> }
    | { kind: 'link'; url: string; title: string; subtitle?: string }
    | { kind: 'copy'; text: string; label?: string }
    | { kind: 'image'; url: string; alt?: string };

function str(value: unknown, max = MAX_TEXT): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    if (!trimmed) return null;
    return trimmed.slice(0, max);
}

function optionalStr(value: unknown, max = MAX_TEXT): string | undefined {
    return str(value, max) ?? undefined;
}

function safeUrl(value: unknown, allowData = false): string | null {
    const raw = str(value, 2000);
    if (!raw) return null;
    if (/^https?:\/\//i.test(raw)) return raw;
    if (allowData && /^data:image\//i.test(raw)) return raw;
    return null;
}

function rows<T>(value: unknown, map: (entry: Record<string, unknown>) => T | null): T[] | null {
    if (!Array.isArray(value) || value.length === 0) return null;
    const out: T[] = [];
    for (const entry of value.slice(0, MAX_ROWS)) {
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
        const mapped = map(entry as Record<string, unknown>);
        if (mapped === null) return null;
        out.push(mapped);
    }
    return out;
}

const MAX_SERIES = 6;
const MAX_POINTS = 60;
const MAX_TREND = 60;

const MAX_MAGNITUDE = 1e15;

function numbers(value: unknown, max: number): number[] | null {
    if (!Array.isArray(value) || value.length === 0) return null;
    const out: number[] = [];
    for (const n of value.slice(0, max)) {
        if (typeof n !== 'number' || !Number.isFinite(n) || Math.abs(n) > MAX_MAGNITUDE) return null;
        out.push(n);
    }
    return out;
}

function parseChart(value: Record<string, unknown>): ChartBlock | null {
    const title = optionalStr(value.title, 120);
    const unit = optionalStr(value.unit, 8);
    const rawType = value.type;
    const type: ChartType = rawType === 'line' || rawType === 'area' || rawType === 'pie' ? rawType : 'bar';

    if (Array.isArray(value.bars)) {
        const bars = rows(value.bars, (bar) => {
            const label = str(bar.label, 60);
            if (label === null || typeof bar.value !== 'number' || !Number.isFinite(bar.value)) return null;
            return { label, value: bar.value };
        });
        if (!bars) return null;
        return { kind: 'chart', type, title, unit, x: bars.map((b) => b.label), series: [{ name: title ?? '', data: bars.map((b) => b.value) }] };
    }

    const x = Array.isArray(value.x) ? value.x.slice(0, MAX_POINTS).map((l) => (typeof l === 'number' ? String(l) : str(l, 40))) : null;
    if (!x || x.length === 0 || x.some((l) => l === null)) return null;
    const labels = x as string[];
    const series = rows(value.series, (s) => {
        const name = str(s.name, 60);
        const data = numbers(s.data, MAX_POINTS);
        if (name === null || !data || data.length !== labels.length) return null;
        return { name, data };
    });
    if (!series || series.length > MAX_SERIES) return null;
    if (type === 'pie' && series.length !== 1) return null;
    return { kind: 'chart', type, title, unit, x: labels, series, stacked: value.stacked === true };
}

export function parseSageUiBlock(source: string): SageUiBlock | null {
    let parsed: unknown;
    try {
        parsed = JSON.parse(source);
    } catch {
        return null;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const value = parsed as Record<string, unknown>;

    switch (value.kind) {
        case 'chart':
            return parseChart(value);
        case 'metric': {
            const items = rows(value.items, (item) => {
                const label = str(item.label, 60);
                const metricValue = str(item.value, 40);
                if (label === null || metricValue === null) return null;
                const tone: MetricItem['tone'] = item.tone === 'up' || item.tone === 'down' || item.tone === 'neutral' ? item.tone : undefined;
                const trend = numbers(item.trend, MAX_TREND);
                return { label, value: metricValue, delta: optionalStr(item.delta, 24), tone, trend: trend ?? undefined };
            });
            return items ? { kind: 'metric', items } : null;
        }
        case 'card': {
            const title = str(value.title);
            if (!title) return null;
            const accent = value.accent;
            return {
                kind: 'card',
                title,
                body: optionalStr(value.body, 2000),
                accent: accent === 'success' || accent === 'warning' || accent === 'danger' ? accent : 'default',
            };
        }
        case 'checklist': {
            const items = rows(value.items, (item) => {
                const label = str(item.label);
                if (label === null) return null;
                return { label, done: item.done === true };
            });
            return items ? { kind: 'checklist', title: optionalStr(value.title), items } : null;
        }
        case 'stat': {
            const items = rows(value.items, (item) => {
                const label = str(item.label, 60);
                const statValue = str(item.value, 60);
                if (label === null || statValue === null) return null;
                return { label, value: statValue };
            });
            return items ? { kind: 'stat', items } : null;
        }
        case 'link': {
            const url = safeUrl(value.url);
            const title = str(value.title);
            if (!url || !title) return null;
            return { kind: 'link', url, title, subtitle: optionalStr(value.subtitle) };
        }
        case 'copy': {
            const text = typeof value.text === 'string' ? value.text.replace(/^\s*\n|\s+$/g, '') : '';
            if (!text.trim() || text.length > MAX_COPY_TEXT) return null;
            return { kind: 'copy', text, label: optionalStr(value.label, 80) };
        }
        case 'image': {
            const url = safeUrl(value.url, true);
            if (!url) return null;
            return { kind: 'image', url, alt: optionalStr(value.alt, 200) };
        }
        default:
            return null;
    }
}
