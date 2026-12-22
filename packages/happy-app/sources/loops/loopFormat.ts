import type { Loop, LoopSchedule, LoopState } from './loopsStore';

export function formatCountdown(nextFireAt: string | null, now: number): string {
    if (!nextFireAt) return '—';
    const target = Date.parse(nextFireAt);
    if (Number.isNaN(target)) return '—';
    const secs = Math.round((target - now) / 1000);
    if (secs <= 0) return 'now';
    if (secs < 60) return `in ${secs}s`;
    if (secs < 3600) return `in ${Math.floor(secs / 60)}m`;
    if (secs < 86400) return `in ${Math.floor(secs / 3600)}h`;
    return `in ${Math.floor(secs / 86400)}d`;
}

export function formatCountdownCoarse(nextFireAt: string | null, now: number): string {
    if (!nextFireAt) return '—';
    const target = Date.parse(nextFireAt);
    if (Number.isNaN(target)) return '—';
    const secs = Math.round((target - now) / 1000);
    if (secs < 60) return 'soon';
    if (secs < 3600) return `in ${Math.floor(secs / 60)}m`;
    if (secs < 86400) return `in ${Math.floor(secs / 3600)}h`;
    return `in ${Math.floor(secs / 86400)}d`;
}

function humanizeSeconds(seconds: number): string {
    if (seconds < 60) return `${seconds}s`;
    if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
    if (seconds < 86400) return `${Math.round(seconds / 3600)}h`;
    return `${Math.round(seconds / 86400)}d`;
}

export function formatSchedule(schedule: LoopSchedule): string {
    switch (schedule.kind) {
        case 'interval': return `every ${humanizeSeconds(schedule.seconds)}`;
        case 'once': return 'once';
        case 'cron': return `cron ${schedule.expr}`;
        default: return '';
    }
}

export function loopStateLabel(state: LoopState): string | null {
    switch (state) {
        case 'armed': return null;
        case 'paused': return 'Paused';
        case 'exhausted': return 'Done';
        case 'cancelled': return 'Cancelled';
        default: return null;
    }
}

export function loopStatusText(loop: Loop, now: number): string {
    return loopStateLabel(loop.state) ?? formatCountdown(loop.nextFireAt, now);
}

export function truncatePrompt(prompt: string, max = 80): string {
    const flat = prompt.replace(/\s+/g, ' ').trim();
    return flat.length <= max ? flat : flat.slice(0, max - 1).trimEnd() + '…';
}

const WEEKDAYS = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

function clock12(d: Date): string {
    const h = d.getHours();
    const m = String(d.getMinutes()).padStart(2, '0');
    return `${h % 12 || 12}:${m} ${h < 12 ? 'AM' : 'PM'}`;
}

function clock24(hour: number, minute: number): string {
    return `${hour}:${String(minute).padStart(2, '0')}`;
}

function everyUnit(n: number, singular: string, plural: string, abbr?: string): string {
    if (n === 1) return `Every ${singular}`;
    return `Every ${n} ${abbr ?? plural}`;
}

function describeInterval(seconds: number): string {
    if (seconds % 86400 === 0) return everyUnit(seconds / 86400, 'day', 'days');
    if (seconds % 3600 === 0) return everyUnit(seconds / 3600, 'hour', 'hours');
    if (seconds % 60 === 0) return everyUnit(seconds / 60, 'minute', 'min', 'min');
    return everyUnit(seconds, 'second', 'sec', 'sec');
}

const num = (s: string): number | null => (/^\d+$/.test(s) ? Number(s) : null);

function describeCron(expr: string): string | null {
    const f = expr.trim().split(/\s+/);
    if (f.length !== 5) return null;
    const [min, hour, dom, mon, dow] = f;
    if (dom !== '*' || mon !== '*') return null;
    const step = (v: string): number | null => { const m = /^\*\/(\d+)$/.exec(v); return m ? Number(m[1]) : null; };

    if (min === '*' && hour === '*' && dow === '*') return 'Every minute';
    if (hour === '*' && dow === '*') {
        const n = step(min);
        if (n && n > 0) return everyUnit(n, 'minute', 'min', 'min');
        if (num(min) === 0) return 'Every hour';
        const m = num(min);
        if (m !== null && m < 60) return `Hourly at :${String(m).padStart(2, '0')}`;
        return null;
    }
    if (num(min) === 0 && dow === '*') {
        const n = step(hour);
        if (n && n > 0) return everyUnit(n, 'hour', 'hours');
    }
    const m = num(min);
    const h = num(hour);
    if (m === null || h === null || m > 59 || h > 23) return null;
    const at = clock24(h, m);
    if (dow === '*') return `Daily at ${at}`;
    if (dow === '1-5') return `Weekdays at ${at}`;
    if (dow === '0,6' || dow === '6,0') return `Weekends at ${at}`;
    const d = num(dow);
    if (d !== null && d <= 7) return `${WEEKDAYS[d % 7]} at ${at}`;
    return null;
}

export function describeSchedule(schedule: LoopSchedule, now: number = Date.now()): string {
    switch (schedule.kind) {
        case 'interval': return describeInterval(schedule.seconds);
        case 'cron': return describeCron(schedule.expr) ?? schedule.expr;
        case 'once': {
            const at = new Date(schedule.at);
            if (Number.isNaN(at.getTime())) return 'Once';
            const today = new Date(now);
            const sameDay = at.getFullYear() === today.getFullYear() && at.getMonth() === today.getMonth() && at.getDate() === today.getDate();
            if (sameDay) return `Once at ${clock12(at)}`;
            const day = at.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
            return `Once ${day} at ${clock12(at)}`;
        }
        default: return '';
    }
}

export function formatCountdownLong(nextFireAt: string | null, now: number): string | null {
    if (!nextFireAt) return null;
    const target = Date.parse(nextFireAt);
    if (Number.isNaN(target)) return null;
    const secs = Math.round((target - now) / 1000);
    if (secs <= 0) return 'now';
    if (secs < 60) return `${secs}s`;
    if (secs < 3600) return `${Math.floor(secs / 60)}m ${secs % 60}s`;
    if (secs < 86400) return `${Math.floor(secs / 3600)}h ${Math.floor((secs % 3600) / 60)}m`;
    return `${Math.floor(secs / 86400)}d ${Math.floor((secs % 86400) / 3600)}h`;
}

export function loopTitle(loop: Pick<Loop, 'name' | 'prompt'>): string {
    const name = loop.name?.trim();
    if (name) return name;
    const firstLine = (loop.prompt ?? '').split('\n').map((l) => l.trim()).find(Boolean) ?? '';
    return truncatePrompt(firstLine, 60);
}
