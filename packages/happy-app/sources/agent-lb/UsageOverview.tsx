import * as React from 'react';
import { View } from 'react-native';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { Text } from '@/components/StyledText';
import type { AgentLBAccount } from './agent-lb-api';
import { canRecover, fableReady, fableWindow, nextFableReset, remaining, resetLabel } from './usage-model';

export function UsageMeter({ title, value, reset, now }: {
    title: string; value: number | null | undefined; reset?: string | number | null; now: number;
}) {
    const { theme } = useUnistyles();
    const percent = value == null ? null : Math.max(0, Math.min(100, value));
    const color = percent === null ? theme.colors.textSecondary
        : percent <= 0 ? theme.colors.textDestructive : percent <= 20 ? theme.colors.agent.awaitingInput : theme.colors.accent;
    return <View style={styles.meter}>
        <Text style={styles.label}>{title}</Text>
        <Text style={[styles.number, { color }]}>{percent === null ? 'Not reported' : `${Math.round(percent)}% left`}</Text>
        <View style={styles.track} accessibilityRole="progressbar" accessibilityLabel={`${title} remaining`}
            accessibilityValue={percent === null ? { text: 'Not reported' } : { min: 0, max: 100, now: percent }}>
            <View style={[styles.fill, { width: `${percent ?? 0}%`, backgroundColor: color }]} />
        </View>
        <Text style={styles.detail}>{percent === null ? 'Usage unavailable' : `${Math.round(100 - percent)}% used`}</Text>
        <Text style={styles.detail}>{resetLabel(reset, now)}</Text>
    </View>;
}

export function FableOverview({ accounts, now }: { accounts: AgentLBAccount[]; now: number }) {
    const claude = accounts.filter((account) => account.provider === 'anthropic');
    if (!claude.length) return null;
    const ready = claude.filter(fableReady);
    const exhausted = claude.filter((account) => canRecover(account) && remaining(fableWindow(account)?.usedPercent) === 0);
    const next = nextFableReset(exhausted, now);
    return <View style={styles.overview}>
        <Text style={styles.eyebrow}>CLAUDE · FABLE</Text>
        <Text style={styles.headline}>{ready.length ? `${ready.length} account${ready.length === 1 ? '' : 's'} ready for Fable`
            : 'No account confirmed ready for Fable'}</Text>
        {ready.map((account) => <Text key={account.accountId} style={styles.available}>
            {account.displayName || account.email} · {remaining(fableWindow(account)?.usedPercent) == null
                ? 'Available · usage not reported' : `${Math.round(remaining(fableWindow(account)?.usedPercent)!)}% Fable left`}
        </Text>)}
        <Text style={styles.detail}>{exhausted.length} Fable-exhausted · {claude.filter((account) => !canRecover(account)).length} paused / needs attention</Text>
        <View style={styles.nextReset}>
            <Text style={styles.label}>NEXT FABLE WEEKLY RESET</Text>
            <Text style={styles.available}>{next ? resetLabel(next.at / 1000, now) : 'No future reset reported for exhausted accounts'}</Text>
            {next && <Text style={styles.detail}>{next.account.displayName || next.account.email}</Text>}
        </View>
        <Text style={styles.detail}>Each account resets on its own schedule. Fable also needs capacity in the session and Claude weekly limits below.</Text>
    </View>;
}

export function AccountUsage({ account, now }: { account: AgentLBAccount; now: number }) {
    const fable = fableWindow(account);
    const sessionHours = (account.windowMinutesPrimary ?? 300) / 60;
    return <>
        {account.provider === 'anthropic' && <Text style={[styles.label, fableReady(account) ? styles.available : styles.detail]}>
            {fableReady(account) ? 'FABLE AVAILABLE' : !canRecover(account) ? `UNAVAILABLE · ${account.status.replaceAll('_', ' ')}`
                : remaining(fable?.usedPercent) === 0 ? 'FABLE EXHAUSTED' : account.fableEligible === false ? 'FABLE NOT ELIGIBLE' : 'FABLE AVAILABILITY NOT CONFIRMED'}
        </Text>}
        <View style={styles.grid}>
            {account.provider === 'anthropic' && <UsageMeter title="Fable · weekly" value={remaining(fable?.usedPercent)} reset={fable?.resetAt} now={now} />}
            <UsageMeter title={`Session · ${sessionHours} hours`} value={account.usage?.primaryRemainingPercent} reset={account.resetAtPrimary} now={now} />
            <UsageMeter title={account.provider === 'anthropic' ? 'Claude · weekly' : 'Weekly'} value={account.usage?.secondaryRemainingPercent} reset={account.resetAtSecondary} now={now} />
        </View>
        {account.lastRefreshAt && <Text style={styles.detail}>Source updated {new Date(account.lastRefreshAt).toLocaleString()}</Text>}
    </>;
}

const styles = StyleSheet.create((theme) => ({
    overview: { padding: theme.spacing.lg, gap: theme.spacing.sm, borderRadius: theme.radius.xl,
        backgroundColor: theme.colors.surfaceHigh, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.accent },
    eyebrow: { color: theme.colors.accent, fontFamily: theme.typography.family.sansSemibold, fontSize: theme.typography.size.footnote },
    headline: { color: theme.colors.text, fontFamily: theme.typography.family.sansSemibold, fontSize: theme.typography.size.title2 },
    available: { color: theme.colors.text, fontFamily: theme.typography.family.sansSemibold, fontSize: theme.typography.size.small },
    nextReset: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.colors.divider, paddingTop: theme.spacing.md, gap: theme.spacing.xs },
    grid: { flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.md },
    meter: { flex: 1, minWidth: 150, gap: theme.spacing.xs, padding: theme.spacing.md,
        backgroundColor: theme.colors.surfaceHigh, borderRadius: theme.radius.md },
    label: { color: theme.colors.text, fontFamily: theme.typography.family.sansSemibold, fontSize: theme.typography.size.small },
    number: { fontFamily: theme.typography.family.mono, fontSize: theme.typography.size.title3 },
    detail: { color: theme.colors.textSecondary, fontFamily: theme.typography.family.sans, fontSize: theme.typography.size.footnote },
    track: { height: theme.spacing.xs, borderRadius: theme.radius.round, backgroundColor: theme.colors.divider, overflow: 'hidden' },
    fill: { height: '100%', borderRadius: theme.radius.round },
}));
