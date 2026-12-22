import * as React from 'react';
import { ScrollView, TextInput, View, useWindowDimensions } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { PressableSurface } from '@/components/PressableSurface';
import { Text } from '@/components/StyledText';
import { useAllMachines } from '@/sync/storage';
import { isMachineOnline } from '@/utils/machineUtils';
import { loadAgentLB, setAgentLBAccountPaused, type AgentLBSnapshot, type PoolWindow, type ProviderScope } from './agent-lb-api';
import { AccountUsage, FableOverview } from './UsageOverview';
import { fableReady } from './usage-model';
import { styles } from './agent-lb-styles';

const REFRESH_MS = 15_000;
const DIALOG_WIDTH = 760;
const DIALOG_HEIGHT = 820;
const scopes: { value: ProviderScope; label: string }[] = [
    { value: 'all', label: 'All' }, { value: 'openai', label: 'Codex' }, { value: 'anthropic', label: 'Claude' },
];

function Action({ label, onPress, selected = false, disabled = false }: {
    label: string; onPress: () => void; selected?: boolean; disabled?: boolean;
}) {
    return <PressableSurface accessibilityRole="button" accessibilityLabel={label}
        accessibilityState={{ selected, disabled }} disabled={disabled} onPress={onPress}
        style={[styles.button, selected && styles.selected]}>
        <Text style={styles.text}>{label}</Text>
    </PressableSurface>;
}

function percent(value: number | null | undefined): string {
    return value == null ? '—' : `${Math.round(value)}%`;
}

function resetTime(value: string | null | undefined): string {
    if (!value) return 'Reset not reported';
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? 'Reset not reported' : `Reset ${date.toLocaleString()}`;
}

function WindowCard({ title, window }: { title: string; window: PoolWindow }) {
    const hasCapacity = window?.capacityCredits == null || window.capacityCredits > 0;
    return <View style={styles.card}>
        <Text style={styles.muted}>{title}</Text>
        <Text style={styles.value}>{hasCapacity ? percent(window?.remainingPercent) : '—'}</Text>
        <Text style={styles.muted}>{hasCapacity ? 'remaining' : 'No capacity reported'}</Text>
        {hasCapacity && window?.remainingCredits != null && <Text style={styles.text}>
            {Math.round(window.remainingCredits).toLocaleString()} / {window.capacityCredits?.toLocaleString() ?? '—'} credits
        </Text>}
        <Text style={styles.muted}>{resetTime(window?.resetAt)}</Text>
    </View>;
}

export function AgentLBDialog({ onClose }: { onClose: () => void }) {
    const { theme } = useUnistyles();
    const { width, height } = useWindowDimensions();
    const machines = useAllMachines().filter(isMachineOnline);
    const [selectedId, setSelectedId] = React.useState<string | null>(null);
    const machineId = selectedId ?? (machines.length === 1 ? machines[0].id : null);
    const machine = machines.find((candidate) => candidate.id === machineId);

    return <View style={[styles.dialog, {
        width: Math.min(DIALOG_WIDTH, width - theme.spacing.xxl),
        maxHeight: Math.min(DIALOG_HEIGHT, height - theme.spacing.xxxl),
    }]} accessibilityViewIsModal>
        <View style={styles.header}>
            <Text style={styles.title}>Agent LB</Text>
            <Action label="Close Agent LB" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={styles.body}>
            <Text style={styles.muted}>Host · {machine?.metadata?.displayName || machine?.metadata?.host || 'Choose a machine'}</Text>
            {(machines.length > 1 || !machine) && <View style={styles.row}>
                {machines.map((candidate) => <Action key={candidate.id}
                    label={candidate.metadata?.displayName || candidate.metadata?.host || candidate.id}
                    selected={candidate.id === machineId} onPress={() => setSelectedId(candidate.id)} />)}
            </View>}
            {machine
                ? <AgentLBContent key={machine.id} machineId={machine.id} />
                : <Text style={styles.text}>{machines.length === 0
                    ? 'No host is online. Connect the sageControl daemon on the machine running Agent LB.'
                    : 'Choose the machine running Agent LB to view its pool and accounts.'}</Text>}
        </ScrollView>
    </View>;
}

function AgentLBContent({ machineId }: { machineId: string }) {
    const { theme } = useUnistyles();
    const [scope, setScope] = React.useState<ProviderScope>('anthropic');
    const [snapshot, setSnapshot] = React.useState<AgentLBSnapshot | null>(null);
    const [error, setError] = React.useState<string | null>(null);
    const [updatedAt, setUpdatedAt] = React.useState<Date | null>(null);
    const [revision, setRevision] = React.useState(0);
    const [loading, setLoading] = React.useState(true);
    const [busyAccount, setBusyAccount] = React.useState<string | null>(null);
    const [query, setQuery] = React.useState('');
    const [status, setStatus] = React.useState('all');
    const [showActivity, setShowActivity] = React.useState(false);
    const now = Date.now();

    React.useEffect(() => {
        let cancelled = false;
        let timer: ReturnType<typeof setTimeout>;
        const refresh = async () => {
            setLoading(true);
            try {
                const result = await loadAgentLB(machineId, scope);
                if (cancelled) return;
                setSnapshot(result);
                setUpdatedAt(new Date());
                setError(null);
            } catch (cause) {
                if (!cancelled) setError(cause instanceof Error ? cause.message : 'Could not load Agent LB.');
            } finally {
                if (!cancelled) {
                    setLoading(false);
                    timer = setTimeout(refresh, REFRESH_MS);
                }
            }
        };
        void refresh();
        return () => { cancelled = true; clearTimeout(timer); };
    }, [machineId, scope, revision]);

    const changeAccount = async (accountId: string, paused: boolean) => {
        setBusyAccount(accountId);
        try {
            await setAgentLBAccountPaused(machineId, accountId, paused);
            setRevision((value) => value + 1);
        } catch (cause) {
            setError(cause instanceof Error ? cause.message : 'Account update failed.');
        } finally { setBusyAccount(null); }
    };
    const scoped = snapshot?.accounts.filter((account) => scope === 'all' || account.provider === scope) ?? [];
    const visible = scoped.filter((account) => (status === 'all' || account.status === status)
        && `${account.displayName ?? ''} ${account.email} ${account.planType}`.toLowerCase().includes(query.toLowerCase()))
        .sort((a, b) => Number(fableReady(b)) - Number(fableReady(a)));
    const accountIds = new Set(scoped.map((account) => account.accountId));
    const requests = snapshot?.requests.filter((request) => scope === 'all' || (request.accountId && accountIds.has(request.accountId))) ?? [];

    return <>
        <View style={styles.row}>
            {scopes.map((item) => <Action key={item.value} label={item.label} selected={scope === item.value}
                disabled={busyAccount !== null} onPress={() => {
                    if (item.value === scope) return;
                    setSnapshot(null); setUpdatedAt(null); setError(null); setStatus('all'); setScope(item.value);
                }} />)}
            <View style={styles.grow} />
            <Action label={loading ? 'Refreshing…' : 'Refresh'} disabled={loading || busyAccount !== null}
                onPress={() => setRevision((value) => value + 1)} />
        </View>
        {error && <Text accessibilityRole="alert" style={styles.error}>{error}{snapshot ? ' Showing last received data.' : ''}</Text>}
        {updatedAt && <Text style={styles.muted}>Updated {updatedAt.toLocaleTimeString()}</Text>}
        {!snapshot && !error && <Text style={styles.muted}>Connecting to Agent LB…</Text>}
        {snapshot && <>
            <FableOverview accounts={scoped} now={now} />
            {scope === 'openai' && <View style={styles.row}>
                <WindowCard title="5-hour pool" window={snapshot.summary.primaryWindow} />
                <WindowCard title="Weekly pool" window={snapshot.summary.secondaryWindow} />
                {snapshot.summary.monthlyWindow && <WindowCard title="Monthly pool" window={snapshot.summary.monthlyWindow} />}
            </View>}
            <Text style={styles.heading}>Accounts · {scoped.length}</Text>
            <TextInput accessibilityLabel="Search Agent LB accounts" placeholder="Search accounts"
                placeholderTextColor={theme.colors.textSecondary} value={query} onChangeText={setQuery} style={styles.search} />
            <View style={styles.row}>
                {['all', ...new Set(scoped.map((account) => account.status))].map((value) => <Action key={value}
                    label={value === 'all' ? 'All statuses' : value.replace('_', ' ')}
                    selected={status === value} onPress={() => setStatus(value)} />)}
            </View>
            {visible.length === 0 && <Text style={styles.muted}>No matching accounts.</Text>}
            {visible.map((account) => <View key={account.accountId} style={styles.account}>
                <View style={styles.row}>
                    <View style={styles.grow}><Text style={styles.heading}>{account.displayName || account.email}</Text>
                        <Text style={styles.muted}>{account.displayName && account.displayName !== account.email ? `${account.email} · ` : ''}Account {account.accountId.slice(-8)}</Text></View>
                    <Text style={styles.muted}>{account.planType} · {account.status.replace('_', ' ')}</Text>
                    <Action label={busyAccount === account.accountId ? 'Updating…' : account.status === 'paused' ? 'Reactivate' : 'Pause'}
                        disabled={busyAccount !== null || loading || error !== null}
                        onPress={() => void changeAccount(account.accountId, account.status !== 'paused')} />
                </View>
                <AccountUsage account={account} now={now} />
            </View>)}
            <Text style={styles.muted}>
                7 days · {snapshot.summary.metrics.requests7d.toLocaleString()} requests · ${snapshot.summary.cost.totalUsd7d.toFixed(2)} API value · {(snapshot.summary.metrics.errorRate7d * 100).toFixed(1)}% errors
            </Text>
            <Action label={showActivity ? 'Hide recent requests' : 'Show recent requests'} onPress={() => setShowActivity(!showActivity)} />
            {showActivity && requests.length === 0 && <Text style={styles.muted}>No recent requests for this provider.</Text>}
            {showActivity && requests.map((request, index) => <View key={`${request.requestId}-${index}`} style={styles.account}>
                <Text style={styles.text}>{request.model} · {request.status}</Text>
                <Text style={styles.muted}>{new Date(request.requestedAt).toLocaleString()}</Text>
                {request.errorMessage && <Text style={styles.error}>{request.errorMessage}</Text>}
            </View>)}
        </>}
    </>;
}
