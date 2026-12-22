import { useProviderSwitchLabel } from '@/panes/provider-switch';
import { useRenderCount } from '@/dev/renderCount';
import { AgentContentView } from '@/components/AgentContentView';
import { AgentGoalBar, type AgentGoalAction } from '@/components/AgentGoalBar';
import { SessionLoopStrip } from '@/loops/SessionLoopStrip';
import { AgentInput } from '@/components/AgentInput';
import { Glass, OrbitIcon, OrbitIconButton, OrbitPressable, OrbitText } from '@/orbit';
import { AgentHeader } from '@/stage/AgentHeader';
import type { PaneChrome } from '@/stage/PaneRow';
import { AgentOffCard, StashLine } from '@/stage/Composer';
import { DecisionCard } from '@/stage/DecisionCard';
import { StatusLine } from '@/stage/StatusLine';
import { QueuedStrip } from '@/stage/QueuedStrip';
import { SubagentDock } from '@/stage/SubagentDock';
import { Inspector, InspectorSheet } from '@/stage/Inspector';
import { useAgentName } from '@/stage/useAgentName';
import { setInspectorOpen, useInspectorOpen } from '@/components/CommandPalette/inspectorState';
import { SkillPillsRow } from '@/components/SkillPillsRow';
import { PaneToolbarRow } from '@/panes/PaneToolbarRow';
import { SubagentStrip } from '@/subagents/SubagentStrip';
import { VoiceWaveform } from '@/components/VoiceWaveform';
import { composeMessageWithSkills, consumeSessionSkills } from '@/components/skillPills';
import { useMessageStash, useMessageStashStore, stashPreview } from './messageStash';
import { resolveVisibleAgentGoalStatus } from '@/components/agentGoalStatus';
import type { MultiTextInputHandle } from '@/components/MultiTextInput';
import { layout } from '@/components/layout';
import {
    getAvailableModels,
    getAvailablePermissionModes,
    getEffortLevelsForModel,
    getRigCurrentModelOptionKey,
    resolveClaudeModelOptionKey,
    resolveCurrentOption,
    EffortLevel,
    type ModeOption,
} from '@/components/modelModeOptions';
import { getSuggestions } from '@/components/autocomplete/suggestions';
import { ChatHeaderView } from '@/components/ChatHeaderView';
import { ChatList } from '@/components/ChatList';
import { Chip } from '@/components/Chip';
import { Deferred } from '@/components/Deferred';
import { EmptyMessages } from '@/components/EmptyMessages';
import { SessionStatusBar } from '@/components/SessionStatusBar';
import { Avatar } from '@/components/Avatar';
import { VoiceAssistantStatusBar } from '@/components/VoiceAssistantStatusBar';
import { useDraft } from '@/hooks/useDraft';
import { useResponseStatus } from '@/hooks/useResponseStatus';
import { explainFailure } from '@/sync/explainFailure';
import { apiSocket } from '@/sync/apiSocket';
import { DelayedResponseNotice } from '@/components/DelayedResponseNotice';
import { useImagePicker } from '@/hooks/useImagePicker';
import { Modal } from '@/modal';
import { toggleVoiceSession } from '@/realtime/voiceControl';
import { gitStatusSync } from '@/sync/gitStatusSync';
import { wakeSession } from '@/sync/wakeSession';
import { sessionAbort, sessionGoalAction, sessionSetAgentModes, spawnSideChat, sessionKill, sessionArchive } from '@/sync/ops';
import { storage, useIsDataReady, useLocalSetting, useRealtimeStatus, useSessionGitStatus, useSessionMessageSummary, useSessionUsage, useSetting, useSideChatSessions } from '@/sync/storage';
import { useSession } from '@/sync/storage';
import { getSessionForkSource } from '@/utils/sessionFork';
import { useHappyAction } from '@/hooks/useHappyAction';
import { HappyError } from '@/utils/errors';
import { Session } from '@/sync/storageTypes';
import { sync } from '@/sync/sync';
import { t } from '@/text';
import { navigateToWorkspaceSession } from '@/navigation/workspace-navigation';
import { recordWorkspaceViewRender, registerWorkspaceViewMount } from '@/navigation/workspace-performance';
import { pruneClosedSideChatIds } from './sideChatProjection';
import { agentLabel, agentOptions, normaliseAgent, switchSessionAgent, type SwitchableAgent } from '@/panes/switchAgent';
import { usePanesStore } from '@/panes/panesStore';
import { isRunningOnMac } from '@/utils/platform';
import { useDeviceType, useHeaderHeight, useIsLandscape, useIsTablet } from '@/utils/responsive';
import { getWikiAffordance, SIDEBAR_MIN_CONTAINER_WIDTH } from '@/utils/sessionWikiAffordance';
import { resolveStatusBarGitBranch } from '@/utils/sessionStatusBar';
import { useSessionWiki } from '@/wiki/wikiFacet';
import { useSessionImmortal, useSessionBackground } from '@/agents/sessionImmortal';
import { setAgentImmortalById, backgroundPaneSession } from '@/agents/agentControl';
import { agentsStore } from '@/agents/agentsStore';
import { sessionOwners } from '@/agents/sessionCard';
import { closeWikiPanel, openWikiPanel } from '@/wiki/wikiStore';
import { AllFilesDiffView } from '@/components/AllFilesDiffView';
import { FileViewPanel } from '@/components/FileViewPanel';
import { prefetchPierreDiff } from '@/components/diff/PierreDiffView';
import { GitFileStatus } from '@/sync/gitStatusFiles';
import { useOverlayNav } from '@/-session/sessionOverlayNav';
import { formatPathRelativeToHome, getResumeCommandBlock, getSessionAvatarId, getSessionName, useSessionStatus } from '@/utils/sessionUtils';
import { useSessionQuickActions } from '@/hooks/useSessionQuickActions';
import { isVersionSupported, MINIMUM_CLI_VERSION } from '@/utils/versionUtils';
import * as Clipboard from 'expo-clipboard';
import { Ionicons, Octicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import * as React from 'react';
import { useMemo } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View, useWindowDimensions, type LayoutChangeEvent } from 'react-native';
import Animated, { FadeIn, FadeOut, useSharedValue, useAnimatedStyle, withTiming, Easing } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import type { ModelMode, PermissionMode } from '@/components/PermissionModeSelector';
import { resolveAgentDefaultConfig } from '@/sync/agentDefaults';
import { agentModesToClearOnAbort } from './abortModeReset';
import { performAgentGoalAction } from './agentGoalActionHandler';
import { MOBILE_GLASS_HEADER_HEIGHT } from '@/components/navigation/headerMetrics';
import {
    getRigIdentity,
    getRigReasoningSelection,
    isRigMetadata,
    isRigModelSelectionEnabled,
    isRigPermissionSelectionEnabled,
    isRigReasoningSelectionEnabled,
    rigCanAbort,
    rigCanBrowseFiles,
    rigCanReadFiles,
    rigCanUseAttachments,
    rigCanUseShell,
} from '@/sync/rig';
import { RigActivityBar } from '@/components/RigActivityBar';
import { SessionHydration } from './SessionHydration';
import { useBootMarkOnce } from '@/utils/bootMarks';
import { RoundButton } from '@/components/RoundButton';
import { containsClaudeLoginSecret, safeChatDraft } from '@/claude-subscription/chat-login-guard';
import { useChatLogin } from '@/claude-subscription/use-chat-login';

export type SessionHeaderMeta = {
    sessionId: string;
    modelLabel: string | null;
    permissionLabel: string | null;
    permissionKey: string | null;
};

export const SessionView = React.memo((props: { id: string; paneChrome?: PaneChrome }) => {
    useRenderCount('SessionView');
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
        recordWorkspaceViewRender('session-view');
    }
    React.useEffect(() => {
        if (typeof __DEV__ === 'undefined' || !__DEV__) return;
        return registerWorkspaceViewMount('session-view');
    }, []);

    const sessionId = props.id;
    const router = useRouter();
    const session = useSession(sessionId);
    const isDataReady = useIsDataReady();
    const { theme } = useUnistyles();
    const isLandscape = useIsLandscape();
    const deviceType = useDeviceType();
    const realtimeStatus = useRealtimeStatus();
    const isTablet = useIsTablet();
    const { width: windowWidth } = useWindowDimensions();
    const isNativePhone = deviceType === 'phone' && Platform.OS !== 'web';
    const [paneWidth, setPaneWidth] = React.useState<number | null>(null);
    const onPaneLayout = React.useCallback((e: LayoutChangeEvent) => {
        const w = e.nativeEvent.layout.width;
        setPaneWidth((prev) => (prev !== null && Math.abs(prev - w) < 1 ? prev : w));
    }, []);
    const availableWidth = paneWidth ?? windowWidth;
    const sessionCharterFull = agentsStore((s) => {
        const card = sessionOwners(s.cards, sessionId)[0];
        const text = (card?.charter ?? '').trim() || (card?.digest ?? '').trim();
        return text || null;
    });
    const zenMode = useLocalSetting('zenMode');
    const inspectorOpen = useInspectorOpen();


    const sessionWikiFacet = useSessionWiki(sessionId);

    const inspectorPrerequisitesMet = (!session || (rigCanBrowseFiles(session.metadata) && rigCanUseShell(session.metadata)))
        && isDataReady && !!session;
    const inspectorDockable = (isRunningOnMac() || Platform.OS === 'web')
        && availableWidth >= INSPECTOR_MIN_CONTAINER_WIDTH
        && inspectorPrerequisitesMet;
    const [inspectorSheet, setInspectorSheet] = React.useState(false);
    const openInspectorSheet = React.useCallback(() => setInspectorSheet(true), []);
    React.useEffect(() => { setInspectorSheet(false); }, [sessionId]);

    const selectInspectorPanel = React.useCallback((panel: string) => {
        storage.getState().applyLocalSettings({ inspectorPanel: panel });
    }, []);

    const isSideChatProjectionEnabled = inspectorOpen || inspectorSheet;
    const rawSideChats = useSideChatSessions(isSideChatProjectionEnabled ? sessionId : null);
    const sideChatForkSource = session ? getSessionForkSource(session) : null;
    const [activeSideChatId, setActiveSideChatId] = React.useState<string | null>(null);
    // Optimistically hide a side chat the instant it's closed. The server's
    // /archive only flips active=false (not lifecycleState), so if the CLI is
    // already dead the fallback archive wouldn't drop the tab via
    const [closedSideChatIds, setClosedSideChatIds] = React.useState<Set<string>>(() => new Set());
    const sideChats = React.useMemo(
        () => rawSideChats.filter((s) => !closedSideChatIds.has(s.id)),
        [rawSideChats, closedSideChatIds],
    );
    React.useEffect(() => {
        setClosedSideChatIds((previous) => pruneClosedSideChatIds(
            previous,
            rawSideChats.map((sideChat) => sideChat.id),
            isSideChatProjectionEnabled,
        ));
    }, [isSideChatProjectionEnabled, rawSideChats]);

    // Best-effort close: kill the agent, fall back to server-side archive.
    const archiveSideChatSession = React.useCallback((id: string) => {
        (async () => {
            const killed = await sessionKill(id);
            if (!killed.success) {
                await sessionArchive(id);
            }
            try {
                await sync.refreshSessions();
            } catch {
                // Broadcast sync reconciles shortly even if this flaked.
            }
        })();
    }, []);

    const [creatingSideChat, createSideChat] = useHappyAction(async () => {
        if (!sideChatForkSource) {
            throw new HappyError(t('sideChat.unavailable'), false);
        }
        const result = await spawnSideChat(sideChatForkSource);
        if (result.type === 'error') {
            throw new HappyError(result.errorMessage, true);
        }
        if (result.type === 'success') {
            setActiveSideChatId(result.sessionId);
            selectInspectorPanel('sideChat');
            if (inspectorDockable) setInspectorOpen(true); else setInspectorSheet(true);
        }
    });

    const closeSideChat = React.useCallback((id: string) => {
        const idx = sideChats.findIndex((s) => s.id === id);
        const neighbour = idx !== -1 ? (sideChats[idx - 1] ?? sideChats[idx + 1] ?? null) : null;
        setActiveSideChatId(neighbour?.id ?? null);
        setClosedSideChatIds((prev) => new Set(prev).add(id));
        if (!neighbour) selectInspectorPanel('changes');
        archiveSideChatSession(id);
    }, [sideChats, selectInspectorPanel, archiveSideChatSession]);

    type OverlayEntry =
        | { kind: 'none' }
        | { kind: 'diff'; file: string }
        | { kind: 'file'; path: string };
    const [overlayHistory, setOverlayHistory] = React.useState<{ stack: OverlayEntry[]; cursor: number }>(
        { stack: [{ kind: 'none' }], cursor: 0 }
    );
    const overlayCurrent = overlayHistory.stack[overlayHistory.cursor] ?? { kind: 'none' };
    const diffViewOpen = overlayCurrent.kind === 'diff';
    const fileViewPath = overlayCurrent.kind === 'file' ? overlayCurrent.path : null;
    const scrollToFile = overlayCurrent.kind === 'diff' ? overlayCurrent.file : null;

    const pushOverlay = React.useCallback((entry: OverlayEntry) => {
        setOverlayHistory((prev) => {
            const truncated = prev.stack.slice(0, prev.cursor + 1);
            truncated.push(entry);
            return { stack: truncated, cursor: truncated.length - 1 };
        });
    }, []);

    const handleSidebarFilePress = React.useCallback((file: GitFileStatus) => {
        if (file.status === 'deleted') return;
        pushOverlay({ kind: 'diff', file: file.fullPath });
        setInspectorSheet(false);
    }, [pushOverlay]);
    const handleAllFilesFilePress = React.useCallback((filePath: string) => {
        pushOverlay({ kind: 'file', path: filePath });
        setInspectorSheet(false);
    }, [pushOverlay]);
    const closeOverlay = React.useCallback(() => {
        setOverlayHistory({ stack: [{ kind: 'none' }], cursor: 0 });
    }, []);

    const inspectorPanelStored = useLocalSetting('inspectorPanel');
    React.useEffect(() => {
        if (!sessionWikiFacet && inspectorPanelStored === 'wiki') selectInspectorPanel('changes');
    }, [sessionWikiFacet, inspectorPanelStored, selectInspectorPanel]);

    // Right-side header content published by the active overlay (diff toggle / save button).
    const [headerRightSlot, setHeaderRightSlot] = React.useState<React.ReactNode>(null);

    // Wire intra-session back / forward into the global SidebarNavigator arrows.
    const canOverlayBack = overlayHistory.cursor > 0;
    const canOverlayForward = overlayHistory.cursor < overlayHistory.stack.length - 1;
    React.useEffect(() => {
        useOverlayNav.getState().publish({
            canBack: canOverlayBack,
            canForward: canOverlayForward,
            back: () => {
                if (!canOverlayBack) return false;
                setOverlayHistory((prev) => (
                    prev.cursor <= 0 ? prev : { ...prev, cursor: prev.cursor - 1 }
                ));
                return true;
            },
            forward: () => {
                if (!canOverlayForward) return false;
                setOverlayHistory((prev) => (
                    prev.cursor >= prev.stack.length - 1 ? prev : { ...prev, cursor: prev.cursor + 1 }
                ));
                return true;
            },
        });
        return () => useOverlayNav.getState().reset();
    }, [canOverlayBack, canOverlayForward]);

    // Warm Pierre's lazy web chunks while the user is still reading chat.
    React.useEffect(() => {
        prefetchPierreDiff();
    }, []);

    const [publishedMeta, setHeaderMeta] = React.useState<SessionHeaderMeta | null>(null);
    const modelLabel = publishedMeta?.sessionId === sessionId ? publishedMeta.modelLabel : null;

    const inspectorProps = {
        sessionId,
        selectedPath: diffViewOpen ? scrollToFile : fileViewPath,
        onFilePress: handleSidebarFilePress,
        onAllFilesFilePress: handleAllFilesFilePress,
        wiki: sessionWikiFacet,
        sideChats,
        activeSideChatId,
        onSelectSideChat: setActiveSideChatId,
        onCloseSideChat: closeSideChat,
        onCreateSideChat: createSideChat,
        canCreateSideChat: !!sideChatForkSource,
        creatingSideChat,
    };

    const showHeader = !(isLandscape && deviceType === 'phone' && Platform.OS !== 'web');
    const overlayChrome = (title: string) => (
        <View
            style={{
                height: 40,
                flexDirection: 'row',
                alignItems: 'center',
                gap: theme.orbit.space[2],
                paddingHorizontal: theme.orbit.space[2],
                borderBottomWidth: 1,
                borderBottomColor: theme.orbit.colors.hairline,
            }}
        >
            <OrbitIconButton icon="back" size="sm" accessibilityLabel={t('common.back')} onPress={closeOverlay} />
            <View style={{ flex: 1, minWidth: 0 }}>
                <OrbitText variant="mono" tone="soft" numberOfLines={1}>{title}</OrbitText>
            </View>
            {headerRightSlot}
        </View>
    );

    const mainContent = (
        <View style={{ flex: 1, backgroundColor: theme.orbit.colors.space }}>
            {showHeader ? (
                <>
                    {session ? (
                        <AgentHeader
                            sessionId={sessionId}
                            modelLabel={modelLabel}
                            charter={sessionCharterFull}
                            compact={deviceType === 'phone' || windowWidth < 600}
                            paneChrome={props.paneChrome}
                            onBack={isNativePhone ? () => router.back() : undefined}
                            onOpenInspector={isNativePhone || !inspectorDockable ? openInspectorSheet : undefined}
                        />
                    ) : isNativePhone ? (
                        <View style={{ paddingTop: 48, paddingLeft: theme.orbit.space[2] }}>
                            <OrbitIconButton icon="back" accessibilityLabel={t('common.back')} onPress={() => router.back()} />
                        </View>
                    ) : null}
                    {/* Voice status bar below header - not on tablet (shown in sidebar) */}
                    {!isTablet && realtimeStatus !== 'disconnected' && (
                        <VoiceAssistantStatusBar variant="full" />
                    )}
                </>
            ) : null}

            <View style={{ flex: 1 }}>
                {!session && !isDataReady ? (
                    <SessionHydration sessionId={sessionId} />
                ) : !session ? (
                    <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', gap: theme.orbit.space[2], padding: theme.orbit.space[5] }}>
                        <OrbitText variant="head" weight="semibold">{t('errors.sessionDeleted')}</OrbitText>
                        <OrbitText variant="label" tone="soft" style={{ textAlign: 'center' }}>{t('errors.sessionDeletedDescription')}</OrbitText>
                    </View>
                ) : (
                    <SessionViewLoaded
                        sessionId={sessionId}
                        session={session}
                        onHeaderMetaChange={setHeaderMeta}
                    />
                )}

                {diffViewOpen && (
                    <Animated.View
                        pointerEvents="box-none"
                        entering={FadeIn.duration(theme.orbit.motion.duration.move)}
                        exiting={FadeOut.duration(theme.orbit.motion.duration.tap)}
                        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.orbit.colors.space }}
                    >
                        {overlayChrome(scrollToFile ?? '')}
                        <View style={{ flex: 1 }}>
                            <AllFilesDiffView
                                sessionId={sessionId}
                                scrollToFile={scrollToFile}
                                onHeaderRightSlotChange={setHeaderRightSlot}
                            />
                        </View>
                    </Animated.View>
                )}
                {fileViewPath && (
                    <Animated.View
                        pointerEvents="box-none"
                        entering={FadeIn.duration(theme.orbit.motion.duration.move)}
                        exiting={FadeOut.duration(theme.orbit.motion.duration.tap)}
                        style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: theme.orbit.colors.space }}
                    >
                        {overlayChrome(fileViewPath)}
                        <View style={{ flex: 1 }}>
                            <FileViewPanel
                                sessionId={sessionId}
                                filePath={fileViewPath}
                                onHeaderRightSlotChange={setHeaderRightSlot}
                            />
                        </View>
                    </Animated.View>
                )}
            </View>
        </View>
    );

    return (
        <View style={{ flex: 1, flexDirection: 'row' }} onLayout={onPaneLayout}>
            <View
                style={{
                    flex: 1,
                    minWidth: 0,
                    // Web-only: isolate the chat subtree's layout from the
                    ...(Platform.OS === 'web' ? { contain: 'layout style paint' as any } : {}),
                }}
            >
                {mainContent}
            </View>
            {inspectorDockable && !zenMode ? <Inspector {...inspectorProps} available /> : null}
            {session ? (
                <InspectorSheet
                    {...inspectorProps}
                    visible={inspectorSheet && (isNativePhone || !inspectorDockable)}
                    onClose={() => setInspectorSheet(false)}
                />
            ) : null}
        </View>
    );
});

const INSPECTOR_MIN_CONTAINER_WIDTH = 760;

// Hoisted so AgentInput's React.memo doesn't see a new array ref on every keystroke
const AGENT_INPUT_AUTOCOMPLETE_PREFIXES = ['@', '/'];

// Imperative handle exposed by ChatComposer so SessionViewLoaded can read /
// clear the message text without subscribing to it (which would re-render
// the whole loaded screen on every keystroke).
type ChatComposerHandle = {
    getMessage: () => string;
    clearMessage: () => void;
    setMessage: (text: string) => void;
    focus: () => void;
};

type ChatComposerProps = Omit<
    React.ComponentProps<typeof AgentInput>,
    'initialValue' | 'onChangeText'
> & {
    sessionId: string;
    onTyping: () => void;
    composerHandleRef: React.RefObject<ChatComposerHandle | null>;
    interceptLogin: (text: string, clear: () => void) => boolean;
};

// Owns the chat-message draft autosave. The textarea itself is uncontrolled:
// keystrokes never round-trip through React state, so the parent can stay
// stable on every keystroke and deletion doesn't batch on a busy main thread.
// `message` here is a low-priority mirror updated via startTransition; it's
// only used to feed useDraft's debounced autosave. Reads/clears on send go
// through the MultiTextInput handle imperatively.
const ChatComposer = React.memo(function ChatComposer(props: ChatComposerProps) {
    const { sessionId, onTyping, composerHandleRef, interceptLogin, ...rest } = props;
    // Synchronously hydrate the textarea with any saved draft so the user sees
    // their work-in-progress on session open without an extra round-trip.
    const initialDraft = React.useMemo(() => {
        return safeChatDraft(storage.getState().sessions[sessionId]?.draft ?? '');
    }, [sessionId]);
    const inputHandleRef = React.useRef<MultiTextInputHandle>(null);
    const [message, setMessage] = React.useState(initialDraft);

    const applyDraft = React.useCallback((text: string) => {
        const safeText = safeChatDraft(text);
        inputHandleRef.current?.setTextAndSelection(safeText, { start: safeText.length, end: safeText.length });
        setMessage(safeText);
    }, []);

    const { clearDraft } = useDraft(sessionId, safeChatDraft(message), applyDraft);

    React.useEffect(() => {
        if (containsClaudeLoginSecret(storage.getState().sessions[sessionId]?.draft ?? '')) clearDraft();
    }, [sessionId, clearDraft]);

    const handleChangeText = React.useCallback((text: string) => {
        if (containsClaudeLoginSecret(text)) {
            interceptLogin(text, () => {
                inputHandleRef.current?.setTextAndSelection('', { start: 0, end: 0 });
                setMessage('');
                clearDraft();
            });
            return;
        }
        // Transition keeps the textarea responsive even when the draft
        // autosave / re-render takes longer than a frame.
        if (text) onTyping();
        React.startTransition(() => setMessage(text));
    }, [interceptLogin, clearDraft, onTyping]);

    React.useImperativeHandle(composerHandleRef, () => ({
        getMessage: () => inputHandleRef.current?.getText() ?? '',
        clearMessage: () => {
            inputHandleRef.current?.setTextAndSelection('', { start: 0, end: 0 });
            setMessage('');
            clearDraft();
        },
        setMessage: (text: string) => {
            const safeText = safeChatDraft(text);
            inputHandleRef.current?.setTextAndSelection(safeText, { start: safeText.length, end: safeText.length });
            setMessage(safeText);
        },
        focus: () => inputHandleRef.current?.focus(),
    }), [clearDraft]);


    return (
        <AgentInput
            {...rest}
            ref={inputHandleRef}
            sessionId={sessionId}
            initialValue={initialDraft}
            onChangeText={handleChangeText}
        />
    );
});

export function SessionViewLoaded({
    sessionId,
    session,
    embedded = false,
    onHeaderMetaChange,
}: {
    sessionId: string;
    session: Session;
    embedded?: boolean;
    onHeaderMetaChange?: (meta: SessionHeaderMeta) => void;
}) {
    useRenderCount('SessionViewLoaded');
    const { theme } = useUnistyles();
    const router = useRouter();
    const safeArea = useSafeAreaInsets();
    const isLandscape = useIsLandscape();
    const deviceType = useDeviceType();
    const isTablet = useIsTablet();
    const { height: windowHeight } = useWindowDimensions();
    // Only the portrait phone chat uses an overlay dock. Tablet, desktop,
    // landscape, and embedded views retain their existing split layout.
    const forceFloatingDock = typeof __DEV__ !== 'undefined' && __DEV__
        && (globalThis as Record<string, unknown>).__sageForceFloatingDock === true;
    const usesFloatingMobileDock = forceFloatingDock || (!embedded
        && deviceType === 'phone'
        && Platform.OS !== 'web'
        && !isRunningOnMac()
        && !isLandscape);
    const [bottomDockInset, setBottomDockInset] = React.useState(0);
    const [isChatAtBottom, setIsChatAtBottom] = React.useState(true);
    const chatAtBottomRef = React.useRef(true);
    const showBottomDockDetails = !usesFloatingMobileDock || isChatAtBottom;
    const usesFloatingMobileDockRef = React.useRef(usesFloatingMobileDock);
    const showBottomDockDetailsRef = React.useRef(showBottomDockDetails);
    usesFloatingMobileDockRef.current = usesFloatingMobileDock;
    showBottomDockDetailsRef.current = showBottomDockDetails;

    const windowHeightRef = React.useRef(windowHeight);
    windowHeightRef.current = windowHeight;
    const handleBottomDockInsetChange = React.useCallback((nextInset: number) => {
        setBottomDockInset((currentInset) => {
            const cappedInset = Math.min(nextInset, Math.round(windowHeightRef.current * 0.65));
            // Hiding the auxiliary dock chrome must not shrink FlatList's
            // spacer: that resize changes its scroll offset and makes the
            const nextReservedInset = Platform.OS === 'ios'
                && usesFloatingMobileDockRef.current
                && !showBottomDockDetailsRef.current
                ? Math.max(currentInset, cappedInset)
                : cappedInset;
            return Math.abs(currentInset - nextReservedInset) < 1
                ? currentInset
                : nextReservedInset;
        });
    }, []);
    const handleChatBottomVisibilityChange = React.useCallback((visible: boolean) => {
        if (!usesFloatingMobileDock || chatAtBottomRef.current === visible) {
            return;
        }
        chatAtBottomRef.current = visible;
        setIsChatAtBottom(visible);
    }, [usesFloatingMobileDock]);

    React.useEffect(() => {
        if (!usesFloatingMobileDock) {
            setBottomDockInset(0);
        }
    }, [usesFloatingMobileDock]);

    React.useEffect(() => {
        chatAtBottomRef.current = true;
        setIsChatAtBottom(true);
    }, [sessionId, usesFloatingMobileDock]);

    const realtimeStatus = useRealtimeStatus();
    const { hasMessages, isLoaded } = useSessionMessageSummary(sessionId);
    useBootMarkOnce(`chat:${sessionId.slice(-6)}:view-loaded`, true);
    useBootMarkOnce(`chat:${sessionId.slice(-6)}:first-message`, isLoaded && hasMessages);
    const acknowledgedCliVersions = useLocalSetting('acknowledgedCliVersions');
    const zenMode = useLocalSetting('zenMode');
    const sessionStatusBarDisplay = useSetting('sessionStatusBarDisplay');
    const statusLineShowsPermission = sessionStatusBarDisplay === 'above' || sessionStatusBarDisplay === 'below';
    const sessionInputHorizontalPadding = Platform.OS === 'web' || isRunningOnMac() || isTablet ? 12 : 8;
    const chatListTopContentInset = embedded || (isLandscape && deviceType === 'phone') ? 12 : undefined;

    // Check if CLI version is outdated and not already acknowledged
    const cliVersion = session.metadata?.version;
    const machineId = session.metadata?.machineId;
    const isCliOutdated = cliVersion && !isVersionSupported(cliVersion, MINIMUM_CLI_VERSION);
    const isAcknowledged = machineId && acknowledgedCliVersions[machineId] === cliVersion;
    const shouldShowCliWarning = isCliOutdated && !isAcknowledged;
    const flavor = session.metadata?.flavor;
    const isRig = isRigMetadata(session.metadata);
    const availableModels = React.useMemo(() => (
        getAvailableModels(flavor, session.metadata, t, session.modelMode)
    ), [flavor, session.metadata, session.modelMode]);
    const availableModes = React.useMemo(() => (
        getAvailablePermissionModes(flavor, session.metadata, t, session.permissionMode)
    ), [flavor, session.metadata, session.permissionMode]);
    const agentDefaultOverrides = useSetting('agentDefaultOverrides');
    const effectiveAgentDefaults = React.useMemo(() => (
        resolveAgentDefaultConfig(agentDefaultOverrides, flavor)
    ), [agentDefaultOverrides, flavor]);

    const permissionMode = React.useMemo<PermissionMode | null>(() => (
        resolveCurrentOption(availableModes, [
            session.permissionMode,
            ...(isRig ? [
                session.metadata?.currentOperatingModeCode,
                session.metadata?.permissionMode,
                session.metadata?.session?.permissionMode,
            ] : [
                effectiveAgentDefaults.permissionMode,
                session.metadata?.currentOperatingModeCode,
            ]),
        ])
    ), [availableModes, session.permissionMode, effectiveAgentDefaults.permissionMode, session.metadata?.currentOperatingModeCode, session.metadata?.permissionMode, session.metadata?.session?.permissionMode, isRig]);

    const modelMode = React.useMemo<ModelMode | null>(() => (
        resolveCurrentOption(availableModels, [
            session.modelMode,
            isRig ? getRigCurrentModelOptionKey(session.metadata)
                : (!flavor || flavor === 'claude')
                    ? resolveClaudeModelOptionKey(session.metadata?.currentModelCode)
                    : session.metadata?.currentModelCode,
            isRig ? undefined : effectiveAgentDefaults.modelMode,
        ])
    ), [availableModels, session.modelMode, effectiveAgentDefaults.modelMode, session.metadata, isRig]);

    // Effort level state
    const modelKey = modelMode?.key ?? 'default';
    const availableEffortLevels = React.useMemo<EffortLevel[]>(() => (
        getEffortLevelsForModel(flavor, modelKey, session.metadata)
    ), [flavor, modelKey, session.metadata]);
    const effortLevel = React.useMemo<EffortLevel | null>(() => (
        resolveCurrentOption(availableEffortLevels, [
            session.effortLevel,
            isRig ? getRigReasoningSelection(session.metadata, modelKey) : effectiveAgentDefaults.effortLevel,
        ])
    ), [availableEffortLevels, session.effortLevel, effectiveAgentDefaults.effortLevel, session.metadata, modelKey, isRig]);

    const agentName = useAgentName(session);
    const sessionStatus = useSessionStatus(session);
    const responseStatus = useResponseStatus(session);
    const sessionUsage = useSessionUsage(sessionId);
    const gitStatus = useSessionGitStatus(sessionId);
    const alwaysShowContextSize = useSetting('alwaysShowContextSize');
    const experiments = useSetting('experiments');
    const { canResume } = useSessionQuickActions(session);
    const isDisconnected = !sessionStatus.isConnected;
    const resumeCommandBlock = getResumeCommandBlock(session);

    const asleep = isDisconnected && canResume;
    const wake = React.useCallback(() => { if (asleep) wakeSession(session); }, [asleep, session]);

    const expImageUpload = useSetting('expImageUpload');
    const {
        selectedImages,
        rejected: rejectedAttachments,
        attachImages,
        removeImage,
        clearImages,
        addImages,
        rejectAttachments,
        dismissRejected,
    } = useImagePicker(sessionId);
    const canUseAttachments = rigCanUseAttachments(session.metadata);
    React.useEffect(() => {
        if (!canUseAttachments && selectedImages.length > 0) {
            clearImages();
        }
    }, [canUseAttachments, selectedImages.length, clearImages]);

    // ChatComposer owns the message state + useDraft subscription. We only
    // hold an imperative handle so handleSend can read the live text and
    // clear it without subscribing to it (which would re-render the whole
    // SessionViewLoaded tree on every keystroke).
    const composerHandleRef = React.useRef<ChatComposerHandle | null>(null);
    const sendingRef = React.useRef(false);
    const [isSending, setIsSending] = React.useState(false);
    const interceptLogin = useChatLogin(sessionId, !flavor || flavor === 'claude');

    // Handle dismissing CLI version warning
    const handleDismissCliWarning = React.useCallback(() => {
        if (machineId && cliVersion) {
            storage.getState().applyLocalSettings({
                acknowledgedCliVersions: {
                    ...acknowledgedCliVersions,
                    [machineId]: cliVersion
                }
            });
        }
    }, [machineId, cliVersion, acknowledgedCliVersions]);

    // Function to update permission mode
    const updatePermissionMode = React.useCallback((mode: PermissionMode) => {
        sessionSetAgentModes(sessionId, { permissionMode: mode.key });
    }, [sessionId]);

    const providerSwitchLabel = useProviderSwitchLabel(sessionId);
    const handleAgentChange = React.useCallback((option: ModeOption) => {
        const agent = normaliseAgent(option.key);
        if (!agent || agent === normaliseAgent(session.metadata?.flavor)) return;
        void switchSessionAgent(sessionId, agent).then((newSessionId) => {
            if (!newSessionId || newSessionId === sessionId) return;
            usePanesStore.getState().adoptIntoFocusedPane(newSessionId);
            navigateToWorkspaceSession(router, newSessionId);
        });
    }, [router, session.metadata?.flavor, sessionId]);

    const updateModelMode = React.useCallback((mode: ModelMode) => {
        const nextEffortLevels = getEffortLevelsForModel(flavor, mode.key, session.metadata);
        const currentEffortSupported = session.effortLevel
            ? nextEffortLevels.some((level) => level.key === session.effortLevel)
            : true;
        sessionSetAgentModes(sessionId, {
            modelMode: mode.key,
            ...(!currentEffortSupported ? { effortLevel: mode.defaultThinkingLevel ?? null } : {}),
        });
    }, [sessionId, flavor, session.metadata, session.effortLevel]);

    const updateEffortLevel = React.useCallback((level: EffortLevel) => {
        sessionSetAgentModes(sessionId, { effortLevel: level.key });
    }, [sessionId]);

    // Memoize header-dependent styles to prevent re-renders
    const headerDependentStyles = React.useMemo(() => ({
        contentContainer: {
            flex: 1
        },
        flatListStyle: {
            marginTop: 0 // No marginTop needed since header is handled by parent
        },
    }), []);

    // handleSend reads the live message via the composer ref, so it doesn't
    // need to re-create on every keystroke.
    const handleSend = React.useCallback(async (typed?: string) => {
        if (sendingRef.current) return;
        const sendingComposer = composerHandleRef.current;
        const liveMessage = typeof typed === 'string' ? typed : (sendingComposer?.getMessage() ?? '');
        if (interceptLogin(liveMessage, () => composerHandleRef.current?.clearMessage())) return;
        if (liveMessage.trim() || (expImageUpload && selectedImages.length > 0)) {
            const attachments = expImageUpload ? selectedImages : undefined;
            const armedSkills = consumeSessionSkills(sessionId);
            const outgoing = composeMessageWithSkills(liveMessage, armedSkills);
            sendingRef.current = true;
            setIsSending(true);
            try {
                const queued = await sync.sendMessage(sessionId, outgoing, { source: 'chat', attachments });
                if (!queued) throw new Error('Message could not be queued');
            } catch (sendError) {
                if (armedSkills.length > 0) {
                    const local = storage.getState().localSettings.sessionSkillPills ?? {};
                    storage.getState().applyLocalSettings({ sessionSkillPills: {
                        ...local, [sessionId]: [...new Set([...(local[sessionId] ?? []), ...armedSkills])],
                    } });
                }
                if (composerHandleRef.current === sendingComposer) {
                    const live = storage.getState().sessions[sessionId];
                    let socketStatus: 'disconnected' | 'connecting' | 'connected' | 'error' | null = null;
                    apiSocket.onStatusChange(status => { socketStatus = status; })();
                    const why = explainFailure({
                        raw: sendError instanceof Error ? sendError.message : null,
                        usageLimits: live?.agentState?.usageLimits,
                        presence: live?.presence,
                        socketStatus,
                    });
                    Modal.alert('Message not sent', why.cause === 'unknown'
                        ? 'Your message is still in the composer. Try sending it again.'
                        : `${why.title}. ${why.body} Your message is still in the composer.`);
                }
                return;
            } finally {
                sendingRef.current = false;
                setIsSending(false);
            }
            if (composerHandleRef.current !== sendingComposer) return;
            if (expImageUpload) attachments?.forEach(attachment => removeImage(attachment.id));
            if (sendingComposer?.getMessage() !== liveMessage) return;
            sendingComposer?.clearMessage();
            const stashed = useMessageStashStore.getState().pop(sessionId);
            if (stashed) {
                composerHandleRef.current?.setMessage(stashed.text);
                if (expImageUpload && stashed.images.length > 0) addImages(stashed.images);
            }
        }
    }, [sessionId, expImageUpload, selectedImages, removeImage, addImages, interceptLogin]);

    const handleStashToggle = React.useCallback((): boolean => {
        const store = useMessageStashStore.getState();
        const existing = store.stashes[sessionId];
        const liveText = composerHandleRef.current?.getMessage() ?? '';
        if (containsClaudeLoginSecret(liveText)) {
            interceptLogin(liveText, () => composerHandleRef.current?.clearMessage());
            return true;
        }
        if (existing) {
            store.pop(sessionId);
            const combined = liveText.trim() ? `${existing.text}\n${liveText}` : existing.text;
            composerHandleRef.current?.setMessage(combined);
            if (expImageUpload && existing.images.length > 0) addImages(existing.images);
            return true;
        }
        if (!liveText.trim() && selectedImages.length === 0) return false;
        store.stash(sessionId, { text: liveText, images: selectedImages });
        composerHandleRef.current?.clearMessage();
        clearImages();
        return true;
    }, [sessionId, expImageUpload, selectedImages, clearImages, addImages, interceptLogin]);
    const stashedMessage = useMessageStash(sessionId);

    const handleAbort = React.useCallback(() => {
        responseStatus.dismiss();
        if (!isRig) {
            sessionSetAgentModes(sessionId, agentModesToClearOnAbort());
        }
        sessionAbort(sessionId);
    }, [sessionId, isRig, responseStatus.dismiss]);

    const handleFileViewerPress = React.useCallback(() => {
        router.push(`/session/${sessionId}/files`);
    }, [router, sessionId]);

    const handleAutocompleteSuggestions = React.useCallback((query: string) => (
        getSuggestions(sessionId, query)
    ), [sessionId]);

    const connectionStatus = React.useMemo(() => {
        if (responseStatus.connectionStatus) return responseStatus.connectionStatus;
        if (sessionStatus.shouldShowStatus === false) return undefined;
        return {
            text: sessionStatus.statusText,
            color: sessionStatus.statusColor,
            dotColor: sessionStatus.statusDotColor,
            isPulsing: sessionStatus.isPulsing,
        };
    }, [responseStatus.connectionStatus?.text, responseStatus.connectionStatus?.color,
        responseStatus.connectionStatus?.isPulsing, sessionStatus.statusText, sessionStatus.statusColor,
        sessionStatus.statusDotColor, sessionStatus.isPulsing, sessionStatus.shouldShowStatus]);

    const usageData = React.useMemo(() => {
        const source = sessionUsage ?? session.latestUsage;
        if (!source) return undefined;
        return {
            inputTokens: source.inputTokens,
            outputTokens: source.outputTokens,
            cacheCreation: source.cacheCreation,
            cacheRead: source.cacheRead,
            contextSize: source.contextSize,
            contextWindow: source.contextWindow,
        };
    }, [sessionUsage, session.latestUsage]);
    const metadataGitBranch = React.useMemo(() => {
        const gitBranch = (session.metadata as { gitBranch?: unknown } | null)?.gitBranch;
        return typeof gitBranch === 'string' && gitBranch.trim() ? gitBranch.trim() : null;
    }, [session.metadata]);
    const statusBarGitBranch = resolveStatusBarGitBranch(gitStatus?.branch, metadataGitBranch);
    const statusBarModelLabel = modelMode?.name ?? session.metadata?.currentModelCode ?? session.modelMode ?? null;
    const statusBarEffortLabel = effortLevel?.name
        ? effortLevel.name.charAt(0).toUpperCase() + effortLevel.name.slice(1)
        : null;

    const permissionChipLabel = permissionMode?.name
        ?? session.metadata?.currentOperatingModeCode
        ?? session.permissionMode
        ?? null;
    const permissionChipKey = permissionMode?.key
        ?? session.permissionMode
        ?? session.metadata?.currentOperatingModeCode
        ?? null;
    React.useEffect(() => {
        onHeaderMetaChange?.({
            sessionId,
            modelLabel: statusBarModelLabel,
            permissionLabel: permissionChipLabel,
            permissionKey: permissionChipKey,
        });
    }, [onHeaderMetaChange, sessionId, statusBarModelLabel, permissionChipLabel, permissionChipKey]);

    const handleMicrophonePress = React.useCallback(async () => {
        await toggleVoiceSession(sessionId);
    }, [sessionId]);

    // Memoize mic button state to prevent flashing during chat transitions
    const micButtonState = useMemo(() => ({
        onMicPress: handleMicrophonePress,
        isMicActive: realtimeStatus === 'connected' || realtimeStatus === 'connecting'
    }), [handleMicrophonePress, realtimeStatus]);

    // Trigger session visibility and initialize git status sync
    React.useLayoutEffect(() => {

        // Trigger session sync
        sync.onSessionVisible(sessionId);

        // Mark session as currently being viewed (clears unread). Skipped when
        // embedded (e.g. the side-chat panel) so a second mounted chat body
        // doesn't steal "currently viewing" from the primary session.
        if (!embedded) {
            storage.getState().setCurrentViewingSession(sessionId);
        }

        // Initialize git status sync for this session
        gitStatusSync.getSync(sessionId).invalidate();

        return () => {
            if (embedded) {
                return;
            }
            // Clear viewing session on unmount
            const current = storage.getState().currentViewingSessionId;
            if (current === sessionId) {
                storage.getState().setCurrentViewingSession(null);
            }
        };
    }, [sessionId, realtimeStatus, embedded]);

    let content = (
        <>
            <Deferred>
                {hasMessages && (
                    <ChatList
                        key={sessionId}
                        session={session}
                        topContentInset={chatListTopContentInset}
                        bottomContentInset={usesFloatingMobileDock ? bottomDockInset : undefined}
                        headerOverlayHeight={0}
                        onBottomDockVisibilityChange={usesFloatingMobileDock
                            ? handleChatBottomVisibilityChange
                            : undefined}
                    />
                )}
            </Deferred>
        </>
    );
    const handleCharterSuggestion = React.useCallback((text: string) => {
        composerHandleRef.current?.setMessage(text);
        composerHandleRef.current?.focus();
    }, []);

    const isEmptySession = isLoaded && !hasMessages;
    React.useEffect(() => {
        if (isEmptySession && (Platform.OS === 'web' || isRunningOnMac())) {
            composerHandleRef.current?.focus();
        }
    }, [isEmptySession, sessionId]);

    const placeholder = !hasMessages ? (
        <>
            {isLoaded ? (
                <EmptyMessages
                    session={session}
                    modelLabel={statusBarModelLabel}
                    permissionLabel={permissionMode?.name ?? null}
                    onSuggestionPress={handleCharterSuggestion}
                />
            ) : (
                <ActivityIndicator size="small" color={theme.colors.textSecondary} />
            )}
        </>
    ) : null;

    const composer = (
        <ChatComposer
            key={sessionId}
            composerHandleRef={composerHandleRef}
            interceptLogin={interceptLogin}
            placeholder={deviceType === 'phone' ? t('stage.composer.placeholderShort') : t('stage.composer.placeholder', { name: agentName.name })}
            sessionId={sessionId}
            permissionMode={permissionMode}
            provider={providerSwitchLabel ? null : {
                label: agentLabel(session.metadata?.flavor),
                options: agentOptions(session.metadata?.flavor).map((o) => ({ key: o.key, name: o.name })),
                onChange: (key: string) => {
                    const option = agentOptions(session.metadata?.flavor).find((o) => o.key === key);
                    if (option) handleAgentChange(option);
                },
            }}
            onPermissionModeChange={isRigPermissionSelectionEnabled(session.metadata) ? updatePermissionMode : undefined}
            availableModes={availableModes}
            modelMode={modelMode}
            availableModels={availableModels}
            onModelModeChange={isRigModelSelectionEnabled(session.metadata) ? updateModelMode : undefined}
            effortLevel={effortLevel}
            availableEffortLevels={availableEffortLevels}
            onEffortLevelChange={isRigReasoningSelectionEnabled(session.metadata) ? updateEffortLevel : undefined}
            metadata={session.metadata}
            connectionStatus={connectionStatus}
            blockSend={isSending || !!providerSwitchLabel || (isRig && session.thinking && session.metadata?.capabilities?.steering !== true)}
            onSend={handleSend}
            onTyping={wake}
            onMicPress={(embedded || (isDisconnected && !asleep)) ? undefined : micButtonState.onMicPress}
            isMicActive={(embedded || (isDisconnected && !asleep)) ? false : micButtonState.isMicActive}
            onAbort={isDisconnected || !rigCanAbort(session.metadata) ? undefined : handleAbort}
            showAbortButton={rigCanAbort(session.metadata) && (Platform.OS === 'web'
                ? sessionStatus.state === 'thinking' || sessionStatus.state === 'waiting'
                : sessionStatus.state === 'thinking')}
            onStashToggle={handleStashToggle}
            selectedImages={expImageUpload && canUseAttachments ? selectedImages : undefined}
            onPickImages={expImageUpload && canUseAttachments ? attachImages : undefined}
            onRemoveImage={expImageUpload && canUseAttachments ? removeImage : undefined}
            onAddImages={expImageUpload && canUseAttachments ? addImages : undefined}
            rejectedAttachments={expImageUpload && canUseAttachments ? rejectedAttachments : undefined}
            onRejectAttachments={expImageUpload && canUseAttachments ? rejectAttachments : undefined}
            onDismissRejected={expImageUpload && canUseAttachments ? dismissRejected : undefined}
            autocompletePrefixes={AGENT_INPUT_AUTOCOMPLETE_PREFIXES}
            autocompleteSuggestions={handleAutocompleteSuggestions}
            usageData={usageData}
            alwaysShowContextSize={alwaysShowContextSize}
            zenMode={zenMode}
        />
    );

    const inactiveHint = showBottomDockDetails && isDisconnected && !canResume && !isRig ? (
        <AgentOffCard resumeCommandBlock={resumeCommandBlock} />
    ) : null;

    const input = (
        <View style={{ gap: theme.orbit.space[2], paddingHorizontal: Platform.OS === 'web' ? 0 : theme.orbit.space[2] }}>
            {inactiveHint}
            <DecisionCard sessionId={sessionId} />
            {responseStatus.delayed ? <DelayedResponseNotice sessionId={sessionId} /> : null}
            {stashedMessage ? (
                <StashLine
                    preview={`${t('session.stash.indicator', { preview: stashPreview(stashedMessage) })}${stashedMessage.images.length > 0 ? ` · ${t('session.stash.images', { count: stashedMessage.images.length })}` : ''}`}
                    onRestore={handleStashToggle}
                />
            ) : null}
            <View style={{ flexDirection: 'row', alignItems: 'stretch', gap: theme.orbit.space[3] }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                    {showBottomDockDetails ? <SkillPillsRow sessionId={sessionId} /> : null}
                    <QueuedStrip session={session} onEdit={(text) => {
                        const handle = composerHandleRef.current;
                        const live = handle?.getMessage() ?? '';
                        handle?.setMessage(live.trim() ? `${text}\n${live}` : text);
                        handle?.focus();
                    }} />
                    <StatusLine session={session} />
                </View>
                {showBottomDockDetails ? <SubagentDock sessionId={sessionId} /> : null}
            </View>
            {composer}
        </View>
    );

    return (
        <>
            {/* CLI Version Warning Overlay - Subtle centered pill */}
            {shouldShowCliWarning && !(isLandscape && deviceType === 'phone') && (
                <View style={{ position: 'absolute', top: theme.orbit.space[2], alignSelf: 'center', zIndex: 998 }}>
                    <OrbitPressable onPress={handleDismissCliWarning} accessibilityLabel={t('sessionInfo.cliVersionOutdated')}>
                        <Glass radius="float" style={{ paddingHorizontal: theme.orbit.space[3], paddingVertical: theme.orbit.space[2], flexDirection: 'row', alignItems: 'center', gap: theme.orbit.space[2] }}>
                            <OrbitIcon name="warning" size={theme.orbit.size.iconSmall} tone="needsYou" />
                            <OrbitText variant="label" weight="semibold" tone="needsYou">{t('sessionInfo.cliVersionOutdated')}</OrbitText>
                            <OrbitIcon name="close" size={theme.orbit.size.iconSmall} tone="soft" />
                        </Glass>
                    </OrbitPressable>
                </View>
            )}

            {/* Main content area - no padding since header is overlay */}
            <View style={{ flexBasis: 0, flexGrow: 1, paddingBottom: safeArea.bottom + ((isRunningOnMac() || Platform.OS === 'web') ? 8 : 0) }}>
                <AgentContentView
                    content={content}
                    input={input}
                    placeholder={placeholder}
                    floatingDock={usesFloatingMobileDock}
                    onDockInsetChange={handleBottomDockInsetChange}
                />
            </View >

            {/* Back button for landscape phone mode when header is hidden */}
            {isLandscape && deviceType === 'phone' && (
                <View style={{ position: 'absolute', top: safeArea.top + 8, left: 16 }}>
                    <OrbitIconButton icon="back" size="lg" accessibilityLabel={t('common.back')} onPress={() => router.back()} />
                </View>
            )}
        </>
    )
}
