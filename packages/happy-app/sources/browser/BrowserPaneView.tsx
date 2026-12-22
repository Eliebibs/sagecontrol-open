import * as React from 'react';
import { KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { BROWSER_SEARCH_URLS, type BrowserOp, type BrowserPageState, type BrowserPasteContent } from '@slopus/happy-wire';

import { Text } from '@/components/StyledText';
import { useLocalSetting } from '@/sync/storage';
import { BrowserPaneClient, type BrowserConnectionStatus } from './browserClient';
import { BrowserViewport } from './BrowserViewport';
import { BrowserAction } from './BrowserAction';
import { BrowserKeyboard } from './BrowserKeyboard';
import { BrowserPasteButton } from './BrowserPasteButton';
import { useBrowserVisibility } from './use-browser-visibility';

interface BrowserPaneProps { machineId: string; tabId: string; paneChrome?: React.ReactNode }
export const BrowserPaneView = React.memo((props: BrowserPaneProps) =>
    <BrowserPane key={`${props.machineId}:${props.tabId}`} {...props} />);

function BrowserPane({ machineId, tabId, paneChrome }: BrowserPaneProps) {
    const { theme } = useUnistyles();
    const searchEngine = useLocalSetting('browserSearchEngine');
    const [page, setPage] = React.useState<BrowserPageState | null>(null);
    const [status, setStatus] = React.useState<BrowserConnectionStatus>('connecting');
    const [detail, setDetail] = React.useState<string>();
    const [error, setError] = React.useState<string | null>(null);
    const [draft, setDraft] = React.useState<string | null>(null);
    const [pending, setPending] = React.useState(false);
    const [keyboard, setKeyboard] = React.useState(false);
    const [compact, setCompact] = React.useState(Platform.OS !== 'web');
    const rootRef = React.useRef<View>(null);
    const addressRef = React.useRef<TextInput>(null);
    const visible = useBrowserVisibility(rootRef);
    const [client] = React.useState(() => new BrowserPaneClient(machineId, tabId, {
        onFrame: () => {}, onState: setPage,
        onStatus: (next, message) => { setStatus(next); setDetail(message); },
    }));
    const fittedForTouch = React.useRef(false);
    React.useEffect(() => {
        if (!addressRef.current?.isFocused()) setDraft(null);
    }, [page?.url]);
    React.useEffect(() => {
        if (status !== 'connected' || !compact || fittedForTouch.current) return;
        fittedForTouch.current = true;
        void client.fitToPane();
    }, [client, compact, status]);
    React.useEffect(() => {
        if (!visible) return;
        client.start();
        const online = () => client.reconnect();
        if (Platform.OS === 'web') window.addEventListener('online', online);
        return () => { client.stop(); if (Platform.OS === 'web') window.removeEventListener('online', online); };
    }, [client, visible]);

    const run = React.useCallback(async (operation: BrowserOp) => {
        setError(null);
        setPending(true);
        try {
            const result = await client.sendOp(operation);
            if (result.state) setPage(result.state);
            if (!result.ok) setError(result.error ?? 'Browser action failed. Try again.');
            return result;
        } finally { setPending(false); }
    }, [client]);
    const submit = async () => {
        const url = draft?.trim();
        if (!url) return;
        const result = await run({ op: 'navigate', url, searchUrl: BROWSER_SEARCH_URLS[searchEngine] });
        if (result.ok) { setDraft(null); addressRef.current?.blur(); }
    };
    const fit = async () => {
        setError(null);
        const result = await client.fitToPane();
        if (!result.ok) setError(result.error ?? 'Could not fit this screen.');
    };
    const paste = React.useCallback((content: BrowserPasteContent | Promise<BrowserPasteContent>) => {
        setError(null); setPending(true);
        void client.paste(content).then((result) => {
            if (!result.ok) setError(result.error ?? 'Could not paste into the page.');
        }).finally(() => setPending(false));
    }, [client]);
    const copy = React.useCallback(async () => {
        const result = await client.sendOp({ op: 'evaluate', fn: `() => {
            const field = document.activeElement;
            if (field instanceof HTMLInputElement && field.type === 'password') return '';
            if ((field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) && field.selectionStart !== null)
                return field.value.slice(field.selectionStart, field.selectionEnd);
            return String(window.getSelection() || '');
        }` });
        if (!result.ok || !result.value) { setError(result.error ?? 'Could not copy selection.'); return; }
        const selection: unknown = JSON.parse(result.value);
        if (typeof selection === 'string' && selection) {
            try { await Clipboard.setStringAsync(selection); }
            catch { setError('Clipboard permission is unavailable on this device.'); }
        }
    }, [client]);
    React.useEffect(() => {
        if (Platform.OS !== 'web') return;
        const root = rootRef.current as unknown as HTMLElement | null;
        const shortcut = (event: KeyboardEvent) => {
            if (!(event.metaKey || event.ctrlKey)) return;
            if (event.key.toLowerCase() === 'l') {
                event.preventDefault(); event.stopPropagation(); addressRef.current?.focus();
            }
            if (event.key.toLowerCase() === 'r') {
                event.preventDefault(); event.stopPropagation(); void run({ op: 'reload' });
            }
        };
        root?.addEventListener('keydown', shortcut, true);
        return () => root?.removeEventListener('keydown', shortcut, true);
    }, [run]);

    const connected = status === 'connected';
    const blank = !page?.url || page.url === 'about:blank';
    const navigation = <>
        <BrowserAction icon="arrow-back" label="Back" disabled={!connected || !page?.canGoBack || pending} onPress={() => void run({ op: 'back' })} />
        <BrowserAction icon="arrow-forward" label="Forward" disabled={!connected || !page?.canGoForward || pending} onPress={() => void run({ op: 'forward' })} />
        <BrowserAction icon="refresh" label="Reload" disabled={!connected || pending} onPress={() => void run({ op: 'reload' })} />
    </>;
    const tools = <>
        <BrowserPasteButton disabled={!connected || pending} onPaste={paste} onError={setError} />
        <BrowserAction icon="scan-outline" label="Fit to this screen" caption="Fit" disabled={!connected} onPress={() => void fit()} />
        <BrowserAction icon="keypad-outline" label="Page keyboard" caption="Type" active={keyboard} disabled={!connected} onPress={() => setKeyboard((value) => !value)} />
    </>;

    return <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.root}>
        <View ref={rootRef} style={styles.root} onLayout={(event) => setCompact(event.nativeEvent.layout.width < 600)}>
            {paneChrome ? <View style={styles.paneHeader} accessibilityLabel="Browser pane controls">
                <Text style={styles.paneTitle} numberOfLines={1}>{page?.title || 'Shared browser'}</Text>
                {paneChrome}
            </View> : null}
            <View style={styles.toolbar}>
                {!compact ? navigation : null}
                <View style={styles.address}>
                    <View style={[styles.dot, { backgroundColor: connected ? theme.colors.success : theme.colors.warning }]}
                        accessibilityLabel={`Browser ${status}`} />
                    <TextInput ref={addressRef} style={styles.url} value={draft ?? (blank ? '' : page?.url ?? '')}
                        placeholder="Search or enter address" placeholderTextColor={theme.colors.input.placeholder}
                        onChangeText={setDraft} onFocus={() => setDraft((value) => value ?? (blank ? '' : page?.url ?? ''))}
                        onBlur={() => setDraft((value) => value === (blank ? '' : page?.url ?? '') ? null : value)}
                        onKeyPress={(event) => { if (event.nativeEvent.key === 'Escape') { setDraft(null); addressRef.current?.blur(); } }}
                        onSubmitEditing={() => void submit()} selectTextOnFocus
                        autoCapitalize="none" autoCorrect={false} returnKeyType="go" accessibilityLabel="Address bar" />
                    {draft !== null ? <BrowserAction icon="arrow-forward" label="Go to address" disabled={!connected || !draft.trim() || pending} onPress={() => void submit()} /> : null}
                </View>
                {!compact ? tools : null}
            </View>
            <View style={[styles.progress, { backgroundColor: pending || page?.loading ? theme.colors.accent : theme.colors.surface }]} />
            {error ? <View style={styles.error} accessibilityRole="alert">
                <Text style={styles.errorText}>{error}</Text>
                <BrowserAction icon="close" label="Dismiss browser error" onPress={() => setError(null)} />
            </View> : null}
            <View style={styles.content}>
                <BrowserViewport client={client} onCopy={() => void copy()} onPaste={paste} onError={setError} />
                {!connected ? <View style={styles.overlay}>
                    <Ionicons name={status === 'error' ? 'cloud-offline-outline' : 'globe-outline'} size={theme.iconSize.xlarge} color={theme.colors.textSecondary} />
                    <Text style={styles.title}>{status === 'error' ? 'Browser unavailable' : page ? 'Reconnecting…' : 'Opening your browser…'}</Text>
                    <Text style={styles.hint}>{detail ?? 'Your page stays on the host. We’ll reconnect automatically.'}</Text>
                    <Pressable accessibilityRole="button" accessibilityLabel="Reconnect browser" style={styles.retry} onPress={() => client.reconnect()}>
                        <Text style={styles.retryText}>Reconnect</Text>
                    </Pressable>
                </View> : blank ? <View style={styles.overlay} pointerEvents="none">
                    <Ionicons name="globe-outline" size={theme.iconSize.xlarge} color={theme.colors.textMuted} />
                    <Text style={styles.title}>One browser. Every device.</Text>
                    <Text style={styles.hint}>Search above. You and your agents share this page.</Text>
                </View> : null}
            </View>
            {keyboard && connected ? <BrowserKeyboard client={client} /> : null}
            {compact ? <View style={styles.bottom}>{navigation}<View style={styles.fill} />{tools}</View> : null}
        </View>
    </KeyboardAvoidingView>;
}

const styles = StyleSheet.create((theme) => ({
    root: { flex: 1, minHeight: 0, minWidth: 0, backgroundColor: theme.colors.surface },
    paneHeader: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.sm, paddingHorizontal: theme.spacing.sm,
        flexShrink: 0, backgroundColor: theme.colors.surfaceHigh, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.colors.divider },
    paneTitle: { flex: 1, minWidth: 0, fontFamily: theme.typography.family.sansMedium, fontSize: theme.typography.size.small,
        color: theme.colors.textSecondary, paddingLeft: theme.spacing.sm },
    toolbar: { flexDirection: 'row', alignItems: 'center', gap: theme.spacing.xs, padding: theme.spacing.sm, backgroundColor: theme.colors.surfaceHigh },
    address: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', borderRadius: theme.radius.md,
        borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border, backgroundColor: theme.colors.surface, paddingLeft: theme.spacing.md },
    dot: { width: theme.browser.statusSize, height: theme.browser.statusSize, borderRadius: theme.radius.round, marginRight: theme.spacing.sm },
    url: { flex: 1, minWidth: 0, height: theme.browser.controlSize, color: theme.colors.text, fontSize: theme.typography.size.callout,
        fontFamily: theme.typography.family.sans, paddingRight: theme.spacing.sm },
    progress: { height: theme.browser.progressHeight },
    content: { flex: 1, minHeight: 0, overflow: 'hidden' },
    overlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: theme.spacing.md,
        padding: theme.spacing.xxl, backgroundColor: theme.colors.surfaceBase },
    title: { fontSize: theme.typography.size.body, color: theme.colors.text, fontFamily: theme.typography.family.sansMedium, textAlign: 'center' },
    hint: { fontSize: theme.typography.size.small, color: theme.colors.textSecondary, textAlign: 'center' },
    retry: { minHeight: theme.browser.controlSize, justifyContent: 'center', paddingHorizontal: theme.spacing.lg, borderRadius: theme.radius.md, backgroundColor: theme.colors.accentMuted },
    retryText: { fontSize: theme.typography.size.body, color: theme.colors.accent, fontFamily: theme.typography.family.sansMedium },
    bottom: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: theme.spacing.sm, borderTopWidth: StyleSheet.hairlineWidth,
        borderTopColor: theme.colors.border, backgroundColor: theme.colors.surfaceHigh },
    fill: { flex: 1 },
    error: { flexDirection: 'row', alignItems: 'center', paddingLeft: theme.spacing.md, backgroundColor: theme.colors.surfaceHigh },
    errorText: { flex: 1, color: theme.colors.textDestructive, fontSize: theme.typography.size.small },
}));
