import * as React from 'react';
import { Platform, Pressable, ScrollView, View, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useUnistyles } from 'react-native-unistyles';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ItemGroup } from '@/components/ItemGroup';
import { SessionView } from '@/-session/SessionView';
import { OrbitButton } from '@/orbit/Button';
import { OrbitField } from '@/orbit/Field';
import { OrbitIcon } from '@/orbit/Icon';
import { OrbitIconButton } from '@/orbit/IconButton';
import { OrbitPressable } from '@/orbit/Pressable';
import { OrbitSegmented } from '@/orbit/Segmented';
import { StatusGlyph } from '@/orbit/StatusGlyph';
import type { StatusState } from '@/orbit/status';
import { OrbitText } from '@/orbit/Text';
import { paneAttention } from '@/panes/commands';
import { usePanesStore } from '@/panes/panesStore';
import { storage } from '@/sync/storage';
import { sync } from '@/sync/sync';
import { navigateToWorkspaceSession } from '@/navigation/workspace-navigation';
import { Modal } from '@/modal';
import { t } from '@/text';
import { startAgentsSync } from './agentsSync';
import { useAllAgents, type AgentCard, type AgentProvider, type AgentState } from './agentsStore';
import { formatLastActive, isCardLive, isSessionRunning } from './agentFormat';
import { searchAgents, projectLabelMap, matchSnippet, charterFirstLine, type MatchSnippet } from './agentSearch';
import { reviveAgentCard, restoreAgentToTab } from './agentControl';
import { RevivePicker, TabPicker } from './RevivePicker';
import { cardStatus, groupByRepo, previewLines, previewSessionId, recentTranscriptText, type GuildShelf } from './guild';

function homeForCard(card: AgentCard): string | undefined {
    return storage.getState().machines[card.machineId]?.metadata?.homeDir ?? undefined;
}

type Scope = 'kept' | 'all' | 'live' | AgentState;

const SCOPE_KEYS: Scope[] = ['kept', 'all', 'live', 'dormant', 'archived'];

const PREVIEW_LINES = 6;

export const GuildPage = React.memo(function GuildPage() {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const params = useLocalSearchParams<{ revive?: string }>();
    const { width, height } = useWindowDimensions();
    const cards = useAllAgents();
    const tabs = usePanesStore((s) => s.tabs);
    storage((s) => s.sessions);
    const sessionMessages = storage((s) => s.sessionMessages);
    const [query, setQuery] = React.useState('');
    const [scope, setScope] = React.useState<Scope>('kept');
    const [reviving, setReviving] = React.useState<AgentCard | null>(null);
    const [placing, setPlacing] = React.useState<AgentCard | null>(null);
    const [expanded, setExpanded] = React.useState<AgentCard | null>(null);

    React.useEffect(() => { startAgentsSync(); }, []);

    const reviveParam = typeof params.revive === 'string' ? params.revive : undefined;
    React.useEffect(() => {
        if (!reviveParam) return;
        const card = cards.find((c) => c.id === reviveParam);
        if (!card) return;
        setReviving(card);
        router.setParams({ revive: undefined } as never);
    }, [reviveParam, cards]);

    const labelByPath = React.useMemo(() => projectLabelMap(cards, homeForCard), [cards]);
    const searching = query.trim().length > 0;
    const texts = React.useMemo(() => {
        if (!searching) return undefined;
        const out: Record<string, string> = {};
        for (const card of cards) {
            const sid = previewSessionId(card);
            const transcript = sid ? sessionMessages[sid] : undefined;
            if (transcript) out[card.id] = recentTranscriptText(transcript.messages);
        }
        return out;
    }, [searching, cards, sessionMessages]);
    const results = React.useMemo(() => {
        const found = searchAgents(cards, {
            query,
            texts,
            immortalOnly: scope === 'kept',
            includeArchived: scope === 'all',
            facets: { state: scope === 'dormant' || scope === 'archived' ? scope : null },
            isLive: isCardLive,
            getHome: homeForCard,
        });
        return scope === 'live' ? found.filter(isSessionRunning) : found;
    }, [cards, query, texts, scope]);
    const shelves = React.useMemo(
        () => groupByRepo(results, (c) => labelByPath.get(c.projectPath) ?? c.projectPath, isSessionRunning),
        [results, labelByPath],
    );
    const liveCount = React.useMemo(() => cards.filter(isSessionRunning).length, [cards]);

    const openSession = React.useCallback((sessionId: string) => {
        usePanesStore.getState().openSession(sessionId);
        navigateToWorkspaceSession(router, sessionId);
    }, [router]);

    const revivePendingRef = React.useRef(false);
    const doRevive = React.useCallback(async (card: AgentCard, provider: AgentProvider, targetTabId: string) => {
        if (revivePendingRef.current) return;
        revivePendingRef.current = true;
        setReviving(null);
        setExpanded(null);
        try {
            await reviveAgentCard(card, { provider, targetTabId });
        } finally {
            revivePendingRef.current = false;
        }
    }, []);

    const doPlace = React.useCallback(async (card: AgentCard, target: { tabId: string } | { newTab: true }) => {
        setPlacing(null);
        setExpanded(null);
        const result = await restoreAgentToTab(card, target);
        if (!result.ok) {
            Modal.alert(t('guildPage.couldNotOpen'), result.error ?? 'Unknown error');
            return;
        }
        const sid = previewSessionId(card);
        if (sid) navigateToWorkspaceSession(router, sid);
    }, [router]);

    const onOpenInTab = React.useCallback((card: AgentCard) => {
        if (isSessionRunning(card)) setPlacing(card); else setReviving(card);
    }, []);

    const phone = width < 700;

    return (
        <View style={{ flex: 1, backgroundColor: o.colors.space }}>
            <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{ paddingTop: o.space[4], paddingBottom: insets.bottom + o.space[6], maxWidth: 720, width: '100%', alignSelf: 'center' }}
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
            >
                <View style={{ paddingHorizontal: o.space[4] + o.space[3], marginBottom: o.space[3] }} accessibilityLabel="Guild summary">
                    <OrbitText variant="label" tone="soft">
                        {cards.length === 0
                            ? t('guildPage.lead')
                            : t('guildPage.summary', {
                                agents: plural(cards.length, 'agent'),
                                repos: plural(new Set(cards.map((c) => labelByPath.get(c.projectPath))).size, 'repo'),
                                live: liveCount,
                            })}
                    </OrbitText>
                </View>

                <View style={{ paddingHorizontal: o.space[4], gap: o.space[3] }}>
                    <OrbitField
                        leading="search"
                        placeholder={t('guildPage.searchPlaceholder')}
                        value={query}
                        onChangeText={setQuery}
                        accessibilityLabel="Search the Guild"
                    />
                    <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                        <OrbitSegmented
                            options={SCOPE_KEYS.map((key) => ({ key, label: t(`guildPage.scopes.${key}`) }))}
                            value={scope}
                            onChange={setScope}
                        />
                    </ScrollView>
                </View>

                {shelves.length === 0 ? (
                    <View style={{ paddingHorizontal: o.space[4] + o.space[3], paddingVertical: o.space[6], gap: o.space[2] }}>
                        <OrbitText variant="head" weight="semibold">{cards.length === 0 ? t('guildPage.noAgents') : t('guildPage.noMatch')}</OrbitText>
                        <OrbitText variant="label" tone="soft" style={{ maxWidth: 480 }}>
                            {cards.length === 0
                                ? t('guildPage.emptyBody')
                                : searching ? t('guildPage.searchEmpty') : t('guildPage.scopeEmpty')}
                        </OrbitText>
                    </View>
                ) : shelves.map((shelf) => (
                    <ItemGroup
                        key={shelf.label}
                        title={`${shelf.label} · ${plural(shelf.cards.length, 'agent')}${shelf.live > 0 ? ` · ${shelf.live} live` : ''}`}
                    >
                        {shelf.cards.map((card) => (
                            <GuildRow
                                key={card.id}
                                card={card}
                                snippet={searching ? matchSnippet(card, query, texts?.[card.id]) : null}
                                onOpen={openSession}
                                onOpenInTab={onOpenInTab}
                                onExpand={setExpanded}
                                onRevive={setReviving}
                            />
                        ))}
                    </ItemGroup>
                ))}
            </ScrollView>

            {expanded && (
                <ExpandedChat
                    card={expanded}
                    phone={phone}
                    width={width}
                    height={height}
                    onClose={() => setExpanded(null)}
                    onOpenInTab={() => onOpenInTab(expanded)}
                />
            )}
            {placing && (
                <TabPicker
                    title={t('guildPage.openIn', { name: placing.name || t('guildPage.agent') })}
                    tabs={tabs}
                    onCancel={() => setPlacing(null)}
                    onPick={(target) => { void doPlace(placing, target); }}
                />
            )}
            {reviving && (
                <RevivePicker
                    card={reviving}
                    tabs={tabs}
                    onCancel={() => setReviving(null)}
                    onConfirm={doRevive}
                />
            )}
        </View>
    );
});

function plural(n: number, noun: string): string {
    return `${n} ${noun}${n === 1 ? '' : 's'}`;
}

function statusStateOf(kind: ReturnType<typeof cardStatus>['kind'], running: boolean): StatusState {
    if (kind === 'blocked') return 'needsYou';
    if (kind === 'unread') return 'readyUnread';
    if (kind === 'working') return 'working';
    return running ? 'ready' : 'off';
}

const GuildRow = React.memo(function GuildRow({ card, snippet, onOpen, onOpenInTab, onExpand, onRevive, showDivider }: {
    card: AgentCard;
    snippet: MatchSnippet | null;
    onOpen: (sessionId: string) => void;
    onOpenInTab: (card: AgentCard) => void;
    onExpand: (card: AgentCard) => void;
    onRevive: (card: AgentCard) => void;
    showDivider?: boolean;
}) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const sessionId = previewSessionId(card);
    const session = storage((s) => (sessionId ? s.sessions[sessionId] : undefined));
    const transcript = storage((s) => (sessionId ? s.sessionMessages[sessionId] : undefined));
    storage((s) => s.unreadSessionIds);
    const running = isSessionRunning(card);
    const [open, setOpen] = React.useState(false);
    const [draft, setDraft] = React.useState('');
    const [sending, setSending] = React.useState(false);

    React.useEffect(() => {
        if (sessionId && session) sync.onSessionVisible(sessionId);
    }, [sessionId, !!session]);

    const lines = React.useMemo(
        () => (transcript ? previewLines(transcript.messages, PREVIEW_LINES) : []),
        [transcript],
    );
    const status = cardStatus({
        running,
        thinking: !!session?.thinking,
        attention: sessionId ? paneAttention(sessionId) : 'none',
        state: card.state,
    });
    const state = statusStateOf(status.kind, running);
    const charter = card.charter.trim();
    const canSend = running && !!sessionId && !!session;
    const openable = !!sessionId && !!session;
    const who = firstWord(card.name) || t('guildPage.agent');
    const shown = snippet ? lines.slice(-3) : lines;
    const slot = o.size.icon + o.space[1];

    const send = React.useCallback(async () => {
        const text = draft.trim();
        if (!text || !sessionId || sending) return;
        setSending(true);
        setDraft('');
        try {
            await sync.sendMessage(sessionId, text);
        } finally {
            setSending(false);
        }
    }, [draft, sessionId, sending]);

    return (
        <View accessibilityLabel={`Master ${card.name}`}>
            <OrbitPressable
                hover
                hoverColor={o.colors.raised}
                onPress={() => setOpen((v) => !v)}
                accessibilityLabel={`What ${card.name} is in charge of`}
                style={{
                    minHeight: o.size.rowDesktop + o.space[3],
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: o.space[3],
                    paddingHorizontal: o.space[3],
                    paddingVertical: o.space[2],
                }}
            >
                <View style={{ width: slot, alignItems: 'center' }}>
                    <StatusGlyph state={state} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: o.space[2] }}>
                        <OrbitText variant="body" weight="semibold" numberOfLines={1} style={{ flexShrink: 1 }}>
                            {card.name || t('sidebar.untitledAgent')}
                        </OrbitText>
                        <View accessibilityLabel={`Status ${status.label}`}>
                            <OrbitText variant="label" tone={state === 'needsYou' ? 'needsYou' : status.hot ? 'core' : 'soft'} numberOfLines={1}>
                                {status.label}
                            </OrbitText>
                        </View>
                    </View>
                    <OrbitText variant="label" tone="soft" numberOfLines={1}>
                        {charterFirstLine(card.charter) || `${card.provider}${card.modelMode ? ` · ${card.modelMode}` : ''} · ${formatLastActive(card)}`}
                    </OrbitText>
                    {snippet && !open ? (
                        <View accessibilityLabel={`Matched in ${snippet.source}`}>
                            <OrbitText variant="label" tone="core" numberOfLines={2}>{highlight(snippet.text, snippet.terms)}</OrbitText>
                        </View>
                    ) : null}
                </View>
                <OrbitIcon name={open ? 'chevronDown' : 'chevronRight'} size={o.size.iconSmall} tone="faint" />
            </OrbitPressable>

            {open ? (
                <View style={{ paddingHorizontal: o.space[3], paddingBottom: o.space[3], paddingLeft: o.space[3] + slot + o.space[3], gap: o.space[3] }}>
                    <OrbitText variant="label" tone="faint">
                        {`${card.provider}${card.modelMode ? ` · ${card.modelMode}` : ''} · ${formatLastActive(card)}`}
                    </OrbitText>
                    <View style={{ gap: o.space[1] }}>
                        <OrbitText variant="micro" tone="soft" weight="semibold" uppercase>{t('guildPage.inChargeOf')}</OrbitText>
                        <OrbitText variant="label" numberOfLines={9}>{charter || t('guildPage.noCharter')}</OrbitText>
                        {card.tags.length > 0 ? <OrbitText variant="label" tone="soft" numberOfLines={2}>{card.tags.join(' · ')}</OrbitText> : null}
                    </View>

                    <Pressable
                        onPress={() => (openable ? onOpen(sessionId!) : onRevive(card))}
                        accessibilityRole="button"
                        accessibilityLabel={`Open ${card.name}`}
                        style={{ gap: o.space[1] }}
                    >
                        {snippet ? (
                            <View accessibilityLabel={`Matched in ${snippet.source}`} style={{ gap: o.space[1], padding: o.space[2], borderRadius: o.radius.control, backgroundColor: o.colors.coreMuted }}>
                                <OrbitText variant="micro" tone="core" weight="semibold" uppercase>{t('guildPage.matchedIn', { source: snippet.source })}</OrbitText>
                                <OrbitText variant="label" numberOfLines={4}>{highlight(snippet.text, snippet.terms)}</OrbitText>
                            </View>
                        ) : null}
                        {shown.length === 0 ? (
                            <OrbitText variant="label" tone="faint">
                                {transcript?.isLoaded || !session ? t('guildPage.nothingSaid') : t('guildPage.loading')}
                            </OrbitText>
                        ) : shown.map((line, i) => (
                            <OrbitText key={i} variant="label" numberOfLines={i === shown.length - 1 ? 5 : 2}>
                                <OrbitText variant="label" weight="semibold" tone={line.role === 'you' ? 'soft' : 'core'}>
                                    {line.role === 'you' ? `${t('guildPage.you')} ` : `${who} `}
                                </OrbitText>
                                {line.text}
                            </OrbitText>
                        ))}
                    </Pressable>

                    {canSend ? (
                        <OrbitField
                            placeholder={t('guildPage.messagePlaceholder', { name: who })}
                            value={draft}
                            onChangeText={setDraft}
                            onSubmitEditing={() => { void send(); }}
                            accessibilityLabel={`Message ${card.name}`}
                        />
                    ) : null}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: o.space[2] }}>
                        {canSend ? (
                            <OrbitButton variant="primary" size="sm" label={t('guildPage.send')} loading={sending} onPress={() => { void send(); }} accessibilityLabel={`Send to ${card.name}`} />
                        ) : (
                            <OrbitButton variant="primary" size="sm" icon="you" label={t('guildPage.wake')} onPress={() => onRevive(card)} accessibilityLabel={`Wake ${card.name}`} />
                        )}
                        <OrbitButton variant="secondary" size="sm" label={t('guildPage.openInSpace')} onPress={() => onOpenInTab(card)} accessibilityLabel={running ? `Open ${card.name} in a tab` : `Wake ${card.name} into a tab`} />
                        <OrbitButton variant="quiet" size="sm" label={t('guildPage.expand')} disabled={!openable} onPress={() => { if (openable) onExpand(card); }} accessibilityLabel={`Expand ${card.name}`} />
                    </View>
                </View>
            ) : null}
            {showDivider ? <View style={{ height: 1, marginLeft: o.space[3] + slot + o.space[3], backgroundColor: o.colors.hairline }} /> : null}
        </View>
    );
});

function ExpandedChat({ card, phone, width, height, onClose, onOpenInTab }: {
    card: AgentCard;
    phone: boolean;
    width: number;
    height: number;
    onClose: () => void;
    onOpenInTab: () => void;
}) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const sessionId = previewSessionId(card);
    const session = storage((s) => (sessionId ? s.sessions[sessionId] : undefined));
    React.useEffect(() => {
        if (Platform.OS !== 'web') return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [onClose]);
    const box = phone
        ? { width, height }
        : { width: Math.min(1040, width - 64), height: Math.min(920, height - 56) };
    return (
        <View
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}
            accessibilityLabel={`Expanded ${card.name}`}
        >
            <Pressable
                style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: o.colors.scrim }}
                onPress={onClose}
                accessibilityLabel="Close expanded chat"
            />
            <View
                style={[{
                    overflow: 'hidden',
                    backgroundColor: o.colors.space,
                    borderRadius: phone ? 0 : o.radius.sheet,
                    borderWidth: phone ? 0 : 1,
                    borderColor: o.colors.hairlineStrong,
                }, box]}
            >
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: o.space[2], paddingLeft: o.space[4], paddingRight: o.space[2], height: 52, borderBottomWidth: 1, borderBottomColor: o.colors.hairline }}>
                    <View style={{ flex: 1 }}>
                        <OrbitText variant="body" weight="semibold" numberOfLines={1}>{card.name || t('guildPage.agent')}</OrbitText>
                    </View>
                    <OrbitButton variant="secondary" size="sm" label={t('guildPage.openInSpace')} onPress={onOpenInTab} accessibilityLabel="Open in tab" />
                    <OrbitIconButton icon="close" accessibilityLabel="Close" onPress={onClose} />
                </View>
                <View style={{ flex: 1 }}>
                    {sessionId && session
                        ? <SessionView id={sessionId} />
                        : <View style={{ padding: o.space[4] }}><OrbitText variant="label" tone="faint">{t('guildPage.noConversation')}</OrbitText></View>}
                </View>
            </View>
        </View>
    );
}

function firstWord(name: string): string {
    return name.trim().split(/[\s:—–-]+/)[0] ?? '';
}

function highlight(text: string, terms: string[]): React.ReactNode {
    const sorted = [...new Set(terms.filter(Boolean))].sort((a, b) => b.length - a.length);
    if (sorted.length === 0) return text;
    const escaped = sorted.map((term) => term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const splitter = new RegExp(`(${escaped.join('|')})`, 'gi');
    const isHit = new RegExp(`^(${escaped.join('|')})$`, 'i');
    return text.split(splitter).map((part, i) => (
        isHit.test(part)
            ? <OrbitText key={i} variant="label" tone="ink" weight="semibold">{part}</OrbitText>
            : <React.Fragment key={i}>{part}</React.Fragment>
    ));
}
