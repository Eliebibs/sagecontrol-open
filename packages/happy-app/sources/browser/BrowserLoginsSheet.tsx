import * as React from 'react';
import { ActivityIndicator, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import type { BrowserLoginJob, BrowserLoginProfile, BrowserLoginsResult } from '@slopus/happy-wire';

import { RoundButton } from '@/components/RoundButton';
import { Text } from '@/components/StyledText';
import { applyBrowserLoginPreview, browserLoginsRPC, waitForBrowserLoginJob } from './browser-logins-rpc';

export function BrowserLoginsSheet({ machineId, machineName, onClose }: {
    machineId: string; machineName: string; onClose?: () => void;
}) {
    const { theme } = useUnistyles();
    const window = useWindowDimensions();
    const [profiles, setProfiles] = React.useState<BrowserLoginProfile[] | null>(null);
    const [selected, setSelected] = React.useState<BrowserLoginProfile | null>(null);
    const [job, setJob] = React.useState<BrowserLoginJob | null>(null);
    const [error, setError] = React.useState<string | null>(null);
    const [busy, setBusy] = React.useState(false);
    const [listAttempt, setListAttempt] = React.useState(0);
    const mounted = React.useRef(false);
    const [confirming, setConfirming] = React.useState(false);
    const action = React.useRef<AbortController | null>(null);

    React.useEffect(() => {
        mounted.current = true;
        return () => { mounted.current = false; action.current?.abort(); };
    }, []);
    const run = React.useCallback(async (start: () => Promise<BrowserLoginsResult>) => {
        if (action.current) return;
        const controller = new AbortController();
        action.current = controller;
        setBusy(true);
        setError(null);
        try {
            const result = await start();
            if (controller.signal.aborted) return;
            if (!result.ok || !result.job) throw new Error(result.error ?? 'The host could not start this action.');
            setJob(result.job);
            const finished = await waitForBrowserLoginJob(machineId, result.job, controller.signal);
            if (controller.signal.aborted) return;
            setJob(finished);
            if (finished.status === 'error') setError(finished.error ?? 'The host could not connect these logins.');
        } catch (failure) {
            if (!controller.signal.aborted && mounted.current) {
                setError(failure instanceof Error ? failure.message : 'Could not reach the host.');
            }
        } finally {
            if (action.current === controller) action.current = null;
            if (mounted.current) setBusy(false);
        }
    }, [machineId]);
    React.useEffect(() => {
        let active = true;
        setProfiles(null);
        setError(null);
        void browserLoginsRPC(machineId, { op: 'list' }).then((result) => {
            if (!active) return;
            if (result.ok && result.profiles) {
                setProfiles(result.profiles);
                if (result.job?.status === 'running') {
                    const existing = result.job;
                    setSelected(result.profiles.find((profile) => profile.browser === existing.browser && profile.profileId === existing.profileId) ?? null);
                    void run(() => Promise.resolve({ ok: true, job: existing }));
                }
            } else { setProfiles([]); setError(result.error ?? 'Could not find browser profiles on this host.'); }
        });
        return () => { active = false; };
    }, [machineId, listAttempt, run]);
    const preview = () => {
        if (!selected) return;
        setJob(null);
        void run(() => browserLoginsRPC(machineId, { op: 'preview', browser: selected.browser, profileId: selected.profileId }));
    };
    const connect = () => {
        if (!selected || !job || busy) return;
        if (!confirming) { setConfirming(true); return; }
        setConfirming(false);
        void run(() => applyBrowserLoginPreview(machineId, selected, job));
    };
    const isPreviewReady = job?.kind === 'preview' && job.status === 'complete' && !!job.summary;
    const isComplete = job?.kind === 'apply' && job.status === 'complete';
    const isRunning = job?.status === 'running';

    return <View style={[styles.card, {
        width: Math.min(window.width - theme.spacing.lg * 2, theme.browser.loginSheetMaxWidth),
        maxHeight: window.height - theme.spacing.xxxl * 2,
    }]}>
        <View style={styles.header}>
            <Text style={styles.title}>Browser logins</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close browser logins" onPress={onClose} style={styles.close}>
                <Ionicons name="close" size={theme.iconSize.large} color={theme.colors.textSecondary} />
            </Pressable>
        </View>
        <Text style={styles.subtitle}>{machineName}</Text>
        <ScrollView style={styles.scroll} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
            <Text style={styles.body}>Choose one browser profile on this host. Only cookies are copied—not saved passwords, passkeys, history or tabs.</Text>
            {profiles === null ? <View style={styles.loading}>
                <ActivityIndicator color={theme.colors.accent} /><Text style={styles.body}>Finding profiles…</Text>
            </View> : profiles.length === 0 ? error ? null : <Text style={styles.body}>No supported profiles found. Cookie import supports Chrome, Brave, Edge, Chromium, Arc, Vivaldi and Firefox on macOS. Safari is not supported.</Text> :
                profiles.map((profile) => {
                    const checked = selected?.browser === profile.browser && selected.profileId === profile.profileId;
                    return <Pressable key={`${profile.browser}:${profile.profileId}`} accessibilityRole="radio"
                        accessibilityLabel={`${profile.browserLabel}, ${profile.profileLabel}, ${profile.profileId}`}
                        accessibilityState={{ checked, disabled: busy || isComplete || isRunning || confirming }} disabled={busy || isComplete || isRunning || confirming}
                        onPress={() => { setSelected(profile); setJob(null); setError(null); }}
                        style={({ pressed }) => [styles.profile, checked && styles.selected, pressed && styles.pressed]}>
                        <View style={styles.profileLabel}><Text style={styles.label}>{profile.browserLabel} · {profile.profileLabel}</Text>
                            <Text style={styles.profileId}>{profile.profileId}</Text></View>
                        <Ionicons name={checked ? 'radio-button-on' : 'radio-button-off'} size={theme.iconSize.large} color={checked ? theme.colors.accent : theme.colors.textSecondary} />
                    </Pressable>;
                })}
            {selected && !isComplete ? <View style={styles.notice}>
                <Text style={styles.body}>Preview may show a macOS Keychain prompt on {machineName}. Approve it there to read this profile’s cookies. Preview does not import anything.</Text>
            </View> : null}
            {isPreviewReady ? <View style={styles.notice}>
                <Text style={styles.label}>{job.summary!.importable} cookies ready · {job.summary!.skipped} skipped</Text>
                <Text style={styles.body}>Partitioned, container and unreadable cookies are skipped. Connecting shares these signed-in sessions with every browser tab and agent on this host.</Text>
            </View> : null}
            {confirming && selected ? <View style={styles.notice} accessibilityLiveRegion="polite">
                <Text style={styles.label}>Connect {selected.browserLabel} · {selected.profileLabel}?</Text>
                <Text style={styles.body}>Every SageBrowser tab and agent on {machineName} can use these signed-in accounts. A site visited by an agent can act with your access. Saved passwords and passkeys are never copied.</Text>
            </View> : null}
            {busy ? <Text style={styles.body} accessibilityLiveRegion="polite">{job?.kind === 'apply'
                ? 'Connecting logins… Closing this sheet will not stop the confirmed import.'
                : `Waiting for ${machineName}… Check the host for a Keychain prompt.`}</Text> : null}
            {isComplete ? <View style={styles.notice} accessibilityLiveRegion="polite">
                <Text style={styles.label}>Logins connected</Text>
                <Text style={styles.body}>{job.summary?.importable ?? 0} cookies imported. Open or reload the site in SageBrowser to check its sign-in. Some sites may still require you to sign in again.</Text>
            </View> : null}
            {error ? <Text style={styles.error} accessibilityRole="alert">{error}</Text> : null}
        </ScrollView>
        <View style={styles.actions}>
            <RoundButton title={confirming ? 'Cancel' : isComplete ? 'Done' : 'Close'} display="inverted" onPress={confirming ? () => setConfirming(false) : onClose} />
            {!isComplete ? <RoundButton title={busy ? 'Working…' : isRunning ? 'Check status' : confirming ? 'Confirm and connect' : isPreviewReady ? 'Connect logins' : profiles?.length ? 'Preview profile' : 'Try again'}
                disabled={busy || profiles === null || (!!profiles.length && !selected && !isRunning) || (isPreviewReady && (!selected || !job.summary?.importable))} loading={busy}
                onPress={() => {
                    if (isRunning) void run(() => Promise.resolve({ ok: true, job }));
                    else if (isPreviewReady) void connect();
                    else if (profiles?.length) preview();
                    else setListAttempt((value) => value + 1);
                }} /> : null}
        </View>
    </View>;
}

const styles = StyleSheet.create((theme) => ({
    card: { backgroundColor: theme.colors.surfaceHighest, borderRadius: theme.radius.xxl, borderCurve: 'continuous',
        borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.modal.border, padding: theme.spacing.xl, gap: theme.spacing.md, ...theme.elevation.high },
    header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    title: { flex: 1, fontFamily: theme.typography.family.sansSemibold, fontSize: theme.typography.size.title3, color: theme.colors.text },
    subtitle: { fontFamily: theme.typography.family.mono, fontSize: theme.typography.size.small, color: theme.colors.textSecondary },
    close: { height: theme.browser.controlSize, width: theme.browser.controlSize, alignItems: 'center', justifyContent: 'center' },
    scroll: { flexShrink: 1 }, content: { gap: theme.spacing.md },
    body: { fontFamily: theme.typography.family.sans, fontSize: theme.typography.size.body, lineHeight: theme.typography.lineHeight.body, color: theme.colors.textSecondary },
    loading: { flexDirection: 'row', gap: theme.spacing.sm, alignItems: 'center', paddingVertical: theme.spacing.md },
    profile: { flexDirection: 'row', gap: theme.spacing.md, alignItems: 'center', padding: theme.spacing.md, minHeight: theme.browser.controlSize,
        borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border, borderRadius: theme.radius.lg, borderCurve: 'continuous', backgroundColor: theme.colors.surface },
    profileLabel: { flex: 1, gap: theme.spacing.xs },
    label: { fontFamily: theme.typography.family.sansMedium, fontSize: theme.typography.size.body, color: theme.colors.text },
    profileId: { fontFamily: theme.typography.family.mono, fontSize: theme.typography.size.footnote, color: theme.colors.textMuted },
    selected: { backgroundColor: theme.colors.accentMuted, borderColor: theme.colors.accentBorder },
    pressed: { backgroundColor: theme.colors.surfacePressed, transform: [{ scale: theme.motion.pressScale }] },
    notice: { padding: theme.spacing.md, gap: theme.spacing.sm, borderRadius: theme.radius.lg, borderCurve: 'continuous', backgroundColor: theme.colors.surface },
    error: { fontFamily: theme.typography.family.sans, fontSize: theme.typography.size.small, color: theme.colors.textDestructive },
    actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: theme.spacing.sm },
}));
