import type { LoopSchedule } from '@slopus/happy-wire';

export function computeNextFire(
  schedule: LoopSchedule,
  afterMs: number,
  anchorMs: number,
): number | null {
  switch (schedule.kind) {
    case 'interval': {
      const stepMs = schedule.seconds * 1000;
      if (stepMs <= 0) return null;
      if (afterMs < anchorMs) return anchorMs;
      const elapsed = afterMs - anchorMs;
      const steps = Math.floor(elapsed / stepMs) + 1;
      return anchorMs + steps * stepMs;
    }
    case 'once': {
      const at = Date.parse(schedule.at);
      if (Number.isNaN(at)) return null;
      return at > afterMs ? at : null;
    }
    case 'cron': {
      return computeCronNextFire(schedule.expr, afterMs);
    }
  }
}

type CronFields = {
  minute: Set<number>;
  hour: Set<number>;
  dom: Set<number>;
  month: Set<number>;
  dow: Set<number>;
  domRestricted: boolean;
  dowRestricted: boolean;
};

const CRON_BOUNDS = {
  minute: [0, 59],
  hour: [0, 23],
  dom: [1, 31],
  month: [1, 12],
  dow: [0, 6],
} as const;

export function parseCron(expr: string): CronFields {
  const parts = expr.trim().split(/\s+/);
  if (parts.length !== 5) {
    throw new Error(`cron expression must have 5 fields, got ${parts.length}: "${expr}"`);
  }
  const minute = parseCronField(parts[0], CRON_BOUNDS.minute[0], CRON_BOUNDS.minute[1]);
  const hour = parseCronField(parts[1], CRON_BOUNDS.hour[0], CRON_BOUNDS.hour[1]);
  const dom = parseCronField(parts[2], CRON_BOUNDS.dom[0], CRON_BOUNDS.dom[1]);
  const month = parseCronField(parts[3], CRON_BOUNDS.month[0], CRON_BOUNDS.month[1]);
  const dowRaw = parseCronField(parts[4], 0, 7);
  const dow = new Set<number>();
  for (const v of dowRaw) dow.add(v === 7 ? 0 : v);

  return {
    minute,
    hour,
    dom,
    month,
    dow,
    domRestricted: parts[2] !== '*',
    dowRestricted: parts[4] !== '*',
  };
}

function parseCronField(field: string, min: number, max: number): Set<number> {
  const out = new Set<number>();
  for (const token of field.split(',')) {
    if (token.length === 0) throw new Error(`empty cron token in "${field}"`);
    let range = token;
    let step = 1;
    const slash = token.indexOf('/');
    if (slash !== -1) {
      range = token.slice(0, slash);
      step = Number(token.slice(slash + 1));
      if (!Number.isInteger(step) || step <= 0) {
        throw new Error(`invalid cron step "${token}"`);
      }
    }

    let lo: number;
    let hi: number;
    if (range === '*') {
      lo = min;
      hi = max;
    } else if (range.includes('-')) {
      const [a, b] = range.split('-');
      lo = Number(a);
      hi = Number(b);
    } else {
      lo = Number(range);
      hi = lo;
    }
    if (!Number.isInteger(lo) || !Number.isInteger(hi) || lo < min || hi > max || lo > hi) {
      throw new Error(`cron value out of range in "${token}" (bounds ${min}-${max})`);
    }
    for (let v = lo; v <= hi; v += step) out.add(v);
  }
  if (out.size === 0) throw new Error(`cron field "${field}" matched nothing`);
  return out;
}

export function computeCronNextFire(expr: string, afterMs: number): number | null {
  const fields = parseCron(expr);

  const d = new Date(afterMs);
  d.setSeconds(0, 0);
  d.setMinutes(d.getMinutes() + 1);

  const MAX_MINUTES = 4 * 366 * 24 * 60;
  for (let i = 0; i < MAX_MINUTES; i++) {
    if (cronMatches(fields, d)) {
      return d.getTime();
    }
    d.setMinutes(d.getMinutes() + 1);
  }
  return null;
}

function cronMatches(f: CronFields, d: Date): boolean {
  if (!f.minute.has(d.getMinutes())) return false;
  if (!f.hour.has(d.getHours())) return false;
  if (!f.month.has(d.getMonth() + 1)) return false;

  const domMatch = f.dom.has(d.getDate());
  const dowMatch = f.dow.has(d.getDay());
  if (f.domRestricted && f.dowRestricted) {
    return domMatch || dowMatch;
  }
  if (f.domRestricted) return domMatch;
  if (f.dowRestricted) return dowMatch;
  return true;
}
