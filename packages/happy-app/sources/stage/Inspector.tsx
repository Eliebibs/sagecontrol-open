import * as React from 'react';
import { Platform, ScrollView, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import {
    OrbitButton, OrbitPressable, OrbitSegmented, OrbitSheet, OrbitText, Hairline, moveTiming, useReducedMotion,
    type OrbitIconName,
} from '@/orbit';
import { AllFilesTab, ChangesPanel, EmptyNote } from '@/components/FilesSidebar';
import { SideChatPanel } from '@/components/SideChatPanel';
import { RigActivityBar } from '@/components/RigActivityBar';
import { Item } from '@/components/Item';
import { ItemGroup } from '@/components/ItemGroup';
import { useInspectorOpen } from '@/components/CommandPalette/inspectorState';
import { openBrowserPane } from '@/browser/openBrowserPane';
import { docStore, machineForSession, useDocSession } from '@/docs/docStore';
import { openDocPaneForSession } from '@/docs/openDocPane';
import { SessionLoopStrip } from '@/loops/SessionLoopStrip';
import { SubagentStrip } from '@/subagents/SubagentStrip';
import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves } from '@/panes/paneTree';
import { storage, useLocalSetting, useSession, useSessionUsage } from '@/sync/storage';
import type { Session } from '@/sync/storageTypes';
import type { GitFileStatus } from '@/sync/gitStatusFiles';
import { t } from '@/text';
import { formatPathRelativeToHome } from '@/utils/sessionUtils';
import { formatResetTime, getContextUsagePercentage, getUsageLimitRows } from '@/utils/sessionStatusBar';
import { WikiPanel } from '@/wiki/WikiPanel';
import type { SessionWiki } from '@/wiki/wikiFacet';
import { inspectorPanels, resolveInspectorPanel, type InspectorPanelKey } from './inspectorModel';

const ICONS: Record<InspectorPanelKey, OrbitIconName> = {
    changes: 'changes', files: 'files', browser: 'browser', docs: 'doc', info: 'info', usage: 'usage', wiki: 'wiki', sideChat: 'split',
};

export interface InspectorProps {
    sessionId: string;
    selectedPath?: string | null;
    onFilePress?: (file: GitFileStatus) => void;
    onAllFilesFilePress?: (filePath: string) => void;
    wiki: SessionWiki | null;
    sideChats: Session[];
    activeSideChatId: string | null;
    onSelectSideChat: (id: string) => void;
    onCloseSideChat: (id: string) => void;
    onCreateSideChat: () => void;
    canCreateSideChat: boolean;
    creatingSideChat: boolean;
}

function label(p: InspectorPanelKey): string {
    switch (p) {
        case 'changes': return t('stage.inspector.changes');
        case 'files': return t('stage.inspector.files');
        case 'browser': return t('stage.inspector.browser');
        case 'docs': return t('stage.inspector.docs');
        case 'info': return t('stage.inspector.info');
        case 'usage': return t('stage.inspector.usage');
        case 'wiki': return t('stage.inspector.wiki');
        case 'sideChat': return t('stage.inspector.sideChat');
    }
}

function BrowserPanel() {
    const { theme } = useUnistyles();
    const hasBrowser = usePanesStore((s) => collectLeaves(s.root).find((l) => l.kind === 'browser') ?? null);
    const [error, setError] = React.useState<string | null>(null);
    return (
        <View style={{ padding: theme.orbit.space[4], gap: theme.orbit.space[3], alignItems: 'flex-start' }}>
            <OrbitText variant="label" tone="soft">{hasBrowser ? t('stage.inspector.browser') : t('stage.inspector.browserHint')}</OrbitText>
            <OrbitButton
                variant={hasBrowser ? 'secondary' : 'primary'}
                label={hasBrowser ? t('stage.inspector.showBrowser') : t('stage.inspector.openBrowser')}
                icon="browser"
                onPress={() => {
                    if (hasBrowser) { usePanesStore.getState().focusLeaf(hasBrowser.id); return; }
                    const result = openBrowserPane();
                    setError(result.ok ? null : result.error ?? null);
                }}
            />
            {error ? <OrbitText variant="label" tone="danger">{error}</OrbitText> : null}
        </View>
    );
}

function DocsPanel({ sessionId }: { sessionId: string }) {
    const { theme } = useUnistyles();
    const machineId = machineForSession(sessionId);
    const state = useDocSession(sessionId);
    React.useEffect(() => {
        if (machineId) void docStore.getState().loadDocs(sessionId, machineId);
    }, [sessionId, machineId]);
    const docs = state.docs ?? [];
    if (docs.length === 0) return <EmptyNote icon="doc" title={t('stage.inspector.noDocs')} />;
    return (
        <ScrollView contentContainerStyle={{ padding: theme.orbit.space[1], paddingBottom: theme.orbit.space[4] }}>
            {docs.map((doc) => (
                <OrbitPressable
                    key={doc.id}
                    hover
                    hoverColor={theme.orbit.colors.raised}
                    accessibilityLabel={doc.title}
                    onPress={() => { openDocPaneForSession(sessionId, doc.id); }}
                    style={{ paddingHorizontal: theme.orbit.space[3], paddingVertical: theme.orbit.space[2], borderRadius: theme.orbit.radius.control }}
                >
                    <OrbitText variant="label" weight="semibold" numberOfLines={1}>{doc.title}</OrbitText>
                    <OrbitText variant="micro" tone="faint" numberOfLines={1}>{doc.path}</OrbitText>
                </OrbitPressable>
            ))}
        </ScrollView>
    );
}

function InfoPanel({ session }: { session: Session }) {
    const m = session.metadata;
    return (
        <ScrollView>
            <ItemGroup title={t('stage.inspector.info')}>
                <Item title={t('sessionInfo.happySessionId')} subtitle={session.id} copy={session.id} showChevron={false} subtitleLines={1} />
                {m?.path ? <Item title={t('sessionInfo.path')} subtitle={formatPathRelativeToHome(m.path, m.homeDir)} copy={m.path} showChevron={false} subtitleLines={1} /> : null}
                {m?.host ? <Item title={t('sessionInfo.host')} subtitle={m.host} showChevron={false} /> : null}
                {m?.flavor ? <Item title={t('sessionInfo.aiProvider')} subtitle={m.flavor} showChevron={false} /> : null}
                {m?.claudeSessionId ? <Item title={t('sessionInfo.claudeCodeSessionId')} subtitle={m.claudeSessionId} copy={m.claudeSessionId} showChevron={false} subtitleLines={1} /> : null}
                {m?.codexThreadId ? <Item title={t('sessionInfo.codexThreadId')} subtitle={m.codexThreadId} copy={m.codexThreadId} showChevron={false} subtitleLines={1} /> : null}
            </ItemGroup>
        </ScrollView>
    );
}

function UsagePanel({ session }: { session: Session }) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const usage = useSessionUsage(session.id) ?? session.latestUsage;
    const rows = getUsageLimitRows(session.agentState?.usageLimits);
    const contextPct = usage?.contextWindow ? getContextUsagePercentage(usage.contextSize, usage.contextWindow) : null;
    return (
        <ScrollView contentContainerStyle={{ padding: s[3], gap: s[4], paddingBottom: s[5] }}>
            {contextPct !== null ? (
                <View style={{ gap: s[1] }}>
                    <OrbitText variant="micro" tone="faint" uppercase weight="semibold">{t('stage.inspector.context')}</OrbitText>
                    <OrbitText variant="label">{t('stage.inspector.contextUsed', { percent: Math.round(contextPct) })}</OrbitText>
                </View>
            ) : null}
            {rows.length > 0 ? (
                <View style={{ gap: s[2] }}>
                    <OrbitText variant="micro" tone="faint" uppercase weight="semibold">{t('stage.inspector.limits')}</OrbitText>
                    {rows.map((row) => (
                        <View key={row.id} style={{ flexDirection: 'row', justifyContent: 'space-between', gap: s[2] }}>
                            <OrbitText variant="label" numberOfLines={1} style={{ flexShrink: 1 }}>{row.label}</OrbitText>
                            <OrbitText variant="label" tone={row.status === 'rejected' ? 'danger' : row.status === 'allowed_warning' ? 'needsYou' : 'soft'}>
                                {row.utilization !== null ? `${row.utilization}%` : ''}{row.resetsAt ? ` · ${formatResetTime(row.resetsAt)}` : ''}
                            </OrbitText>
                        </View>
                    ))}
                </View>
            ) : null}
            <View style={{ gap: s[2] }}>
                <OrbitText variant="micro" tone="faint" uppercase weight="semibold">{t('stage.inspector.loops')}</OrbitText>
                <SessionLoopStrip sessionId={session.id} />
                <OrbitText variant="micro" tone="faint" uppercase weight="semibold">{t('stage.inspector.subagents')}</OrbitText>
                <SubagentStrip sessionId={session.id} />
                <RigActivityBar metadata={session.metadata} />
            </View>
        </ScrollView>
    );
}

export function InspectorBody(props: InspectorProps) {
    const { theme } = useUnistyles();
    const session = useSession(props.sessionId);
    const stored = useLocalSetting('inspectorPanel');
    const available = React.useMemo(
        () => inspectorPanels({ wiki: !!props.wiki, sideChat: props.canCreateSideChat || props.sideChats.length > 0 }),
        [props.wiki, props.canCreateSideChat, props.sideChats.length],
    );
    const panel = resolveInspectorPanel(stored, available);
    const select = React.useCallback((key: InspectorPanelKey) => {
        storage.getState().applyLocalSettings({ inspectorPanel: key });
    }, []);

    if (!session) return <EmptyNote icon="info" title={t('stage.inspector.noSession')} />;
    return (
        <View style={{ flex: 1 }}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ padding: theme.orbit.space[3] }}>
                <OrbitSegmented
                    options={available.map((key) => ({ key, label: label(key), icon: ICONS[key] }))}
                    value={panel}
                    onChange={select}
                />
            </ScrollView>
            <Hairline />
            <View style={{ flex: 1, paddingTop: theme.orbit.space[2] }}>
                {panel === 'changes' ? <ChangesPanel sessionId={props.sessionId} selectedPath={props.selectedPath} onFilePress={props.onFilePress} /> : null}
                {panel === 'files' ? <AllFilesTab sessionId={props.sessionId} selectedPath={props.selectedPath ?? null} onFilePress={props.onAllFilesFilePress} /> : null}
                {panel === 'browser' ? <BrowserPanel /> : null}
                {panel === 'docs' ? <DocsPanel sessionId={props.sessionId} /> : null}
                {panel === 'info' ? <InfoPanel session={session} /> : null}
                {panel === 'usage' ? <UsagePanel session={session} /> : null}
                {panel === 'wiki' && props.wiki ? <WikiPanel sessionId={props.sessionId} wiki={props.wiki} /> : null}
                {panel === 'sideChat' ? (
                    <SideChatPanel
                        parentSessionId={props.sessionId}
                        sideChats={props.sideChats}
                        activeSideChatId={props.activeSideChatId}
                        onSelectSideChat={props.onSelectSideChat}
                        onCloseSideChat={props.onCloseSideChat}
                        onCreateSideChat={props.onCreateSideChat}
                        canCreateSideChat={props.canCreateSideChat}
                        creatingSideChat={props.creatingSideChat}
                    />
                ) : null}
            </View>
        </View>
    );
}

export function Inspector(props: InspectorProps & { available: boolean }) {
    const { theme } = useUnistyles();
    const open = useInspectorOpen() && props.available;
    const reduced = useReducedMotion();
    const progress = useSharedValue(open ? 1 : 0);
    React.useEffect(() => { progress.value = withTiming(open ? 1 : 0, moveTiming()); }, [open]);
    const slide = useAnimatedStyle(() => ({
        opacity: progress.value,
        transform: [{ translateX: reduced ? 0 : (1 - progress.value) * theme.orbit.space[5] }],
    }));
    const [mounted, setMounted] = React.useState(open);
    React.useEffect(() => {
        if (open) { setMounted(true); return; }
        const timer = setTimeout(() => setMounted(false), theme.orbit.motion.duration.move);
        return () => clearTimeout(timer);
    }, [open]);
    if (!open && !mounted) return null;
    return (
        <View
            style={{
                width: open ? theme.orbit.size.inspectorWidth : 0,
                overflow: 'hidden',
                backgroundColor: theme.orbit.colors.panel,
                borderLeftWidth: 1,
                borderLeftColor: theme.orbit.colors.hairline,
            }}
        >
            <Animated.View style={[{ width: theme.orbit.size.inspectorWidth, flex: 1 }, slide]}>
                <InspectorBody {...props} />
            </Animated.View>
        </View>
    );
}

export function InspectorSheet({ visible, onClose, ...props }: InspectorProps & { visible: boolean; onClose: () => void }) {
    return (
        <OrbitSheet visible={visible} onClose={onClose}>
            <View style={{ height: Platform.OS === 'web' ? 520 : 560 }}>
                <InspectorBody {...props} />
            </View>
        </OrbitSheet>
    );
}
