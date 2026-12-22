import type { AgentLBAccount } from './agent-lb-api';

export const FABLE_QUOTA = 'anthropic_fable_scoped_weekly';
export function fableWindow(account: AgentLBAccount) {
    return account.additionalQuotas?.find((quota) => quota.quotaKey === FABLE_QUOTA)?.primaryWindow;
}
export function remaining(used: number | null | undefined): number | null {
    return used == null ? null : Math.max(0, Math.min(100, 100 - used));
}
export function resetMillis(value: string | number | null | undefined): number | null {
    if (value == null) return null;
    const result = typeof value === 'number' ? value * 1000 : Date.parse(value);
    return Number.isFinite(result) ? result : null;
}
export function canRecover(account: AgentLBAccount): boolean {
    return !['paused', 'deactivated', 'reauth_required'].includes(account.status)
        && !account.deactivationReason && account.subscription?.status !== 'canceled'
        && account.routingPolicy !== 'disabled';
}
export function fableReady(account: AgentLBAccount): boolean {
    return canRecover(account) && account.status === 'active' && account.fableEligible === true
        && (remaining(fableWindow(account)?.usedPercent) ?? 1) > 0
        && (account.usage?.primaryRemainingPercent ?? 1) > 0
        && (account.usage?.secondaryRemainingPercent ?? 1) > 0;
}
export function nextFableReset(accounts: AgentLBAccount[], now: number) {
    return accounts.filter(canRecover).map((account) => ({
        account, at: resetMillis(fableWindow(account)?.resetAt),
    })).filter((item): item is { account: AgentLBAccount; at: number } => item.at !== null && item.at > now)
        .sort((a, b) => a.at - b.at)[0] ?? null;
}
export function resetLabel(value: string | number | null | undefined, now: number): string {
    const at = resetMillis(value);
    if (at === null) return 'Reset time not reported';
    if (at <= now) return 'Reset time passed · awaiting fresh usage';
    const minutes = Math.ceil((at - now) / 60_000);
    const duration = minutes >= 1440 ? `${Math.floor(minutes / 1440)}d ${Math.floor(minutes % 1440 / 60)}h`
        : minutes >= 60 ? `${Math.floor(minutes / 60)}h ${minutes % 60}m` : `${minutes}m`;
    return `Resets in ${duration} · ${new Date(at).toLocaleString(undefined, {
        weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZoneName: 'short',
    })}`;
}
