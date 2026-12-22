import { describe, expect, it } from 'vitest';
import { accountsSchema } from './agent-lb-api';
import { FABLE_QUOTA, fableReady, fableWindow, nextFableReset, remaining, resetLabel } from './usage-model';
import { vi } from 'vitest';
vi.mock('@/sync/ops', () => ({ machineBash: vi.fn() }));

const now = Date.parse('2026-09-20T18:00:00Z');
function account(id: string, used = 100, reset = now / 1000 + 3600) {
    return accountsSchema.parse({ accounts: [{ accountId: id, provider: 'anthropic', email: `${id}@example.com`,
        planType: 'claude', status: 'active', fableEligible: used < 100,
        usage: { primaryRemainingPercent: 90, secondaryRemainingPercent: 40 },
        additionalQuotas: [{ quotaKey: FABLE_QUOTA, primaryWindow: { usedPercent: used, resetAt: reset } }],
    }] }).accounts[0];
}
describe('Claude quota interpretation', () => {
    it('reads the Fable scoped weekly primary window, not general weekly usage', () => {
        const a = account('one', 96);
        expect(remaining(fableWindow(a)?.usedPercent)).toBe(4);
        expect(fableReady(a)).toBe(true);
        expect(remaining(undefined)).toBeNull();
        expect(remaining(120)).toBe(0);
    });
    it('requires both session and general weekly capacity as well as Fable eligibility', () => {
        const a = account('one', 10);
        expect(fableReady({ ...a, usage: { primaryRemainingPercent: 0 } })).toBe(false);
        expect(fableReady({ ...a, usage: { secondaryRemainingPercent: 0 } })).toBe(false);
        expect(fableReady({ ...a, fableEligible: false })).toBe(false);
        expect(fableReady({ ...a, status: 'reauth_required' })).toBe(false);
    });
    it('when every account is exhausted selects the next future reset and names its account', () => {
        const later = account('later', 100, now / 1000 + 7200);
        const soon = account('soon');
        const stale = account('stale', 100, now / 1000 - 10);
        expect(nextFableReset([later, stale, soon], now)?.account.accountId).toBe('soon');
        expect(nextFableReset([stale], now)).toBeNull();
        expect(nextFableReset([{ ...soon, status: 'paused' }, later], now)?.account.accountId).toBe('later');
    });
    it('distinguishes missing and elapsed reset timestamps from future countdowns', () => {
        expect(resetLabel(null, now)).toBe('Reset time not reported');
        expect(resetLabel(now / 1000 - 1, now)).toContain('awaiting fresh usage');
        expect(resetLabel(now / 1000 + 3600, now)).toContain('Resets in 1h 0m');
    });
});
