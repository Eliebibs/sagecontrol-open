type Subscriber = {
    granularityMs: number;
    lastNotified: number;
    cb: (now: number) => void;
};

const subscribers = new Set<Subscriber>();
let timer: ReturnType<typeof setInterval> | null = null;
let basePeriodMs = 0;

function desiredPeriod(): number {
    let min = Infinity;
    for (const s of subscribers) min = Math.min(min, s.granularityMs);
    return min === Infinity ? 0 : min;
}

function tick(): void {
    const now = Date.now();
    for (const s of subscribers) {
        if (now - s.lastNotified >= s.granularityMs - 25) {
            s.lastNotified = now;
            s.cb(now);
        }
    }
}

function reschedule(): void {
    const period = desiredPeriod();
    if (period === basePeriodMs) return;
    basePeriodMs = period;
    if (timer) {
        clearInterval(timer);
        timer = null;
    }
    if (period > 0) {
        timer = setInterval(tick, period);
    }
}

export function subscribeClock(granularityMs: number, cb: (now: number) => void): () => void {
    const sub: Subscriber = { granularityMs, lastNotified: Date.now(), cb };
    subscribers.add(sub);
    reschedule();
    return () => {
        if (!subscribers.delete(sub)) return;
        reschedule();
    };
}

export const __clock = {
    subscriberCount: () => subscribers.size,
    isRunning: () => timer !== null,
    periodMs: () => basePeriodMs,
};
