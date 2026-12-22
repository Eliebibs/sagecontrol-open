export const THINK_RATE_LIMIT = 30;
export const THINK_RATE_WINDOW_MS = 60_000;

export interface RateLimitDecision {
    allowed: boolean;
    remaining: number;
    retryAfterMs: number;
}

export class ThinkRateLimiter {
    private readonly calls = new Map<string, number[]>();

    constructor(
        private readonly limit: number = THINK_RATE_LIMIT,
        private readonly windowMs: number = THINK_RATE_WINDOW_MS,
    ) {}

    take(userId: string, now: number = Date.now()): RateLimitDecision {
        const cutoff = now - this.windowMs;
        const recent = (this.calls.get(userId) ?? []).filter((t) => t > cutoff);

        if (recent.length >= this.limit) {
            this.calls.set(userId, recent);
            const retryAfterMs = Math.max(0, recent[0] + this.windowMs - now);
            return { allowed: false, remaining: 0, retryAfterMs };
        }

        recent.push(now);
        this.calls.set(userId, recent);
        return { allowed: true, remaining: this.limit - recent.length, retryAfterMs: 0 };
    }

    prune(now: number = Date.now()): void {
        const cutoff = now - this.windowMs;
        for (const [userId, times] of this.calls) {
            if (times.every((t) => t <= cutoff)) this.calls.delete(userId);
        }
    }

    get size(): number {
        return this.calls.size;
    }
}
