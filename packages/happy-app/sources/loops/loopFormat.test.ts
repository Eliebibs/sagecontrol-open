import { describe, expect, it } from 'vitest';

import { formatCountdown, formatCountdownCoarse, formatSchedule, loopStateLabel, loopStatusText, truncatePrompt } from './loopFormat';
import type { Loop } from './loopsStore';

const T0 = Date.parse('2026-08-01T12:00:00.000Z');
const at = (offsetSecs: number) => new Date(T0 + offsetSecs * 1000).toISOString();

describe('formatCountdown', () => {
    it('shows seconds under a minute', () => {
        expect(formatCountdown(at(12), T0)).toBe('in 12s');
        expect(formatCountdown(at(59), T0)).toBe('in 59s');
    });
    it('shows whole minutes, hours, days above', () => {
        expect(formatCountdown(at(240), T0)).toBe('in 4m');
        expect(formatCountdown(at(3 * 3600), T0)).toBe('in 3h');
        expect(formatCountdown(at(2 * 86400), T0)).toBe('in 2d');
    });
    it('collapses a due/overdue fire to "now"', () => {
        expect(formatCountdown(at(0), T0)).toBe('now');
        expect(formatCountdown(at(-30), T0)).toBe('now');
    });
    it('renders a dash for no next fire or a bad timestamp', () => {
        expect(formatCountdown(null, T0)).toBe('—');
        expect(formatCountdown('not-a-date', T0)).toBe('—');
    });
});

describe('formatCountdownCoarse', () => {
    it('collapses anything under a minute to "soon" (no seconds on a 30s tick)', () => {
        expect(formatCountdownCoarse(at(5), T0)).toBe('soon');
        expect(formatCountdownCoarse(at(59), T0)).toBe('soon');
        expect(formatCountdownCoarse(at(0), T0)).toBe('soon');
        expect(formatCountdownCoarse(at(-30), T0)).toBe('soon');
    });
    it('shows whole minutes, hours, days above', () => {
        expect(formatCountdownCoarse(at(240), T0)).toBe('in 4m');
        expect(formatCountdownCoarse(at(3 * 3600), T0)).toBe('in 3h');
        expect(formatCountdownCoarse(at(2 * 86400), T0)).toBe('in 2d');
    });
    it('renders a dash for no next fire or a bad timestamp', () => {
        expect(formatCountdownCoarse(null, T0)).toBe('—');
        expect(formatCountdownCoarse('not-a-date', T0)).toBe('—');
    });
});

describe('formatSchedule', () => {
    it('humanizes intervals', () => {
        expect(formatSchedule({ kind: 'interval', seconds: 30 })).toBe('every 30s');
        expect(formatSchedule({ kind: 'interval', seconds: 300 })).toBe('every 5m');
        expect(formatSchedule({ kind: 'interval', seconds: 7200 })).toBe('every 2h');
    });
    it('labels once and cron', () => {
        expect(formatSchedule({ kind: 'once', at: at(60) })).toBe('once');
        expect(formatSchedule({ kind: 'cron', expr: '*/5 * * * *' })).toBe('cron */5 * * * *');
    });
});

describe('loopStateLabel / loopStatusText', () => {
    const base: Loop = {
        id: 'l1', name: 'watch CI', sessionId: 's1', machineId: 'm1',
        prompt: 'p', schedule: { kind: 'interval', seconds: 60 },
        state: 'armed', nextFireAt: at(240), lastFiredAt: null, fireCount: 0,
        maxFires: 10, createdBy: 'agent', createdAt: at(-60),
    };
    it('armed contributes no label so the countdown speaks', () => {
        expect(loopStateLabel('armed')).toBeNull();
        expect(loopStatusText(base, T0)).toBe('in 4m');
    });
    it('non-live states show why they are not counting', () => {
        expect(loopStatusText({ ...base, state: 'paused' }, T0)).toBe('Paused');
        expect(loopStatusText({ ...base, state: 'exhausted' }, T0)).toBe('Done');
    });
});

describe('truncatePrompt', () => {
    it('collapses whitespace and leaves short prompts intact', () => {
        expect(truncatePrompt('  check\n the   build ')).toBe('check the build');
    });
    it('clips long prompts with an ellipsis', () => {
        const out = truncatePrompt('x'.repeat(200), 20);
        expect(out.length).toBe(20);
        expect(out.endsWith('…')).toBe(true);
    });
});

import { describeSchedule, formatCountdownLong, loopTitle } from './loopFormat';

describe('describeSchedule', () => {
    const cron = (expr: string) => describeSchedule({ kind: 'cron', expr });
    it('words intervals with the largest exact unit', () => {
        expect(describeSchedule({ kind: 'interval', seconds: 15 * 60 })).toBe('Every 15 min');
        expect(describeSchedule({ kind: 'interval', seconds: 30 })).toBe('Every 30 sec');
        expect(describeSchedule({ kind: 'interval', seconds: 60 })).toBe('Every minute');
        expect(describeSchedule({ kind: 'interval', seconds: 3600 })).toBe('Every hour');
        expect(describeSchedule({ kind: 'interval', seconds: 2 * 3600 })).toBe('Every 2 hours');
        expect(describeSchedule({ kind: 'interval', seconds: 90 * 60 })).toBe('Every 90 min');
        expect(describeSchedule({ kind: 'interval', seconds: 86400 })).toBe('Every day');
    });
    it('words common cron patterns', () => {
        expect(cron('0 9 * * *')).toBe('Daily at 9:00');
        expect(cron('30 14 * * *')).toBe('Daily at 14:30');
        expect(cron('*/15 * * * *')).toBe('Every 15 min');
        expect(cron('* * * * *')).toBe('Every minute');
        expect(cron('0 * * * *')).toBe('Every hour');
        expect(cron('0 */6 * * *')).toBe('Every 6 hours');
        expect(cron('0 9 * * 1-5')).toBe('Weekdays at 9:00');
        expect(cron('0 9 * * 1')).toBe('Mondays at 9:00');
        expect(cron('0 9 * * 0')).toBe('Sundays at 9:00');
    });
    it('returns the raw expression for anything it does not know', () => {
        expect(cron('0 9 1 * *')).toBe('0 9 1 * *');
        expect(cron('5-10 9 * * *')).toBe('5-10 9 * * *');
        expect(cron('nonsense')).toBe('nonsense');
    });
    it('words a one-shot, with the date only when it is not today', () => {
        const base = new Date(2026, 10, 1, 9, 0, 0);
        const sameDay = new Date(2026, 10, 1, 15, 30, 0).toISOString();
        const later = new Date(2026, 10, 3, 9, 5, 0).toISOString();
        expect(describeSchedule({ kind: 'once', at: sameDay }, base.getTime())).toBe('Once at 3:30 PM');
        expect(describeSchedule({ kind: 'once', at: later }, base.getTime())).toBe('Once Nov 3 at 9:05 AM');
        expect(describeSchedule({ kind: 'once', at: 'garbage' }, base.getTime())).toBe('Once');
    });
    it('writes midnight and noon on a 12-hour clock', () => {
        const base = new Date(2026, 10, 1, 8, 0, 0).getTime();
        expect(describeSchedule({ kind: 'once', at: new Date(2026, 10, 1, 0, 0).toISOString() }, base)).toBe('Once at 12:00 AM');
        expect(describeSchedule({ kind: 'once', at: new Date(2026, 10, 1, 12, 0).toISOString() }, base)).toBe('Once at 12:00 PM');
    });
});

describe('formatCountdownLong', () => {
    it('keeps the second while the wait is under an hour', () => {
        expect(formatCountdownLong(at(12), T0)).toBe('12s');
        expect(formatCountdownLong(at(4 * 60 + 12), T0)).toBe('4m 12s');
    });
    it('goes coarser above', () => {
        expect(formatCountdownLong(at(2 * 3600 + 5 * 60 + 9), T0)).toBe('2h 5m');
        expect(formatCountdownLong(at(86400 + 3 * 3600), T0)).toBe('1d 3h');
    });
    it('handles due and missing targets', () => {
        expect(formatCountdownLong(at(-5), T0)).toBe('now');
        expect(formatCountdownLong(null, T0)).toBeNull();
        expect(formatCountdownLong('nope', T0)).toBeNull();
    });
});

describe('loopTitle', () => {
    it('prefers the name', () => {
        expect(loopTitle({ name: ' Watch CI ', prompt: 'x' })).toBe('Watch CI');
    });
    it('falls back to the first prompt line, clipped to 60', () => {
        expect(loopTitle({ name: '', prompt: '\n  Check the deploy\nthen report' })).toBe('Check the deploy');
        const long = 'a'.repeat(100);
        const out = loopTitle({ name: '', prompt: long });
        expect(out.length).toBe(60);
        expect(out.endsWith('…')).toBe(true);
    });
});
