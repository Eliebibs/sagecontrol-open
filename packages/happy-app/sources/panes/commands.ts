import { router } from 'expo-router';
import { navigateToWorkspaceSession } from '@/navigation/workspace-navigation';
import { splitWithNewSession } from './splitWithNewSession';
import { FAVORITE_SKILLS, composeMessageWithSkills, consumeSessionSkills } from '@/components/skillPills';

import { machineSpawnNewSession, sessionAbort } from '@/sync/ops';
import { storage } from '@/sync/storage';
import { sync } from '@/sync/sync';
import { allLoops, loopsForSession, type Loop, type LoopState } from '@/loops/loopsStore';
import { pauseLoop as controlPause, resumeLoop as controlResume, cancelLoop as controlCancel } from '@/loops/loopControl';

import { allAgents, agentById, type AgentCard, type AgentProvider } from '@/agents/agentsStore';
import { searchAgents, projectLabelMap, charterFirstLine } from '@/agents/agentSearch';
import { charterForCard, sessionCharter, cardForSession } from '@/agents/sessionCard';
import { isCardLive, formatLastActive } from '@/agents/agentFormat';
import { reviveAgentCard, archiveAgentCard } from '@/agents/agentControl';
import { PROJECTS } from './projects';
import '@/wiki/wikiStore';
import { sessionWiki } from '@/wiki/wikiFacet';
import {
    wikiListVoice,
    wikiReadVoice,
    wikiSearchVoice,
    type WikiResolveDeps,
} from '@/wiki/wikiVoice';

import { collectLeaves } from './paneTree';
import { routeTargetSessionId, tabLabel, usePanesStore, type SplitDirection, type Tab } from './panesStore';

function routeToCurrentTarget(): void {
    const target = routeTargetSessionId();
    if (!target) return;
    navigateToWorkspaceSession(router, target, undefined, { nativeMode: 'navigate' });
}

function revealAndHighlight(found: { tab: Tab; leaf: { id: string } }): void {
    const store = usePanesStore.getState();
    if (found.tab.id !== store.activeTabId) {
        store.switchTab(found.tab.id);
        routeToCurrentTarget();
    }
    store.highlightPane(found.tab.id, found.leaf.id);
}

export function resolveProject(spoken: string): { key: string; path: string } | null {
    const q = spoken.trim().toLowerCase();
    for (const [key, def] of Object.entries(PROJECTS)) {
        if (key === q || def.aliases.some((a) => a === q)) return { key, path: def.path };
    }
    for (const [key, def] of Object.entries(PROJECTS)) {
        if (def.aliases.some((a) => q.includes(a))) return { key, path: def.path };
    }
    return null;
}

export type Attention = 'blocked' | 'unread' | 'none';

export function attentionOf(status: string, unread: boolean): Attention {
    if (status === 'waiting-for-you') return 'blocked';
    if (unread) return 'unread';
    return 'none';
}

export function aggregateAttention(kinds: Attention[]): Attention {
    if (kinds.includes('blocked')) return 'blocked';
    if (kinds.includes('unread')) return 'unread';
    return 'none';
}

export interface LoopSummary {
    id: string;
    name: string;
    state: LoopState;
    nextFireAt: string | null;
    fireCount: number;
}

function summarizeLoop(l: Loop): LoopSummary {
    return { id: l.id, name: l.name, state: l.state, nextFireAt: l.nextFireAt, fireCount: l.fireCount };
}

function loopsOf(sessionId: string): LoopSummary[] {
    return loopsForSession(sessionId).map(summarizeLoop);
}

export interface BackgroundAgentView {
    cardId: string;
    name: string;
    sessionId: string;
    project: string | null;
    status: string;
    unread: boolean;
    attention: Attention;
    pendingPermissions: { requestId: string; tool: string }[];
    loops: LoopSummary[];
    homeTabName: string | null;
    charter: string | null;
}

export interface PaneView {
    pane: number;
    sessionId: string;
    name: string;
    project: string | null;
    status: string;
    unread: boolean;
    attention: Attention;
    focused: boolean;
    pendingPermissions: { requestId: string; tool: string }[];
    loops: LoopSummary[];
    hasWiki: boolean;
    charter: string | null;
}

export interface TabView {
    tab: number;
    name: string;
    active: boolean;
    panes: PaneView[];
}

export interface WorkspaceView {
    activeTab: number | null;
    tabs: TabView[];
    background: BackgroundAgentView[];
}

export interface CommandResult {
    ok: boolean;
    message: string;
    [key: string]: unknown;
}

const ok = (message: string, extra: Record<string, unknown> = {}): CommandResult =>
    ({ ok: true, message, ...extra });
const fail = (message: string): CommandResult => ({ ok: false, message });

export function paneNumbering(tab: Tab) {
    return collectLeaves(tab.root).map((leaf, i) => ({ number: i + 1, leaf }));
}

function projectOf(sessionId: string): string | null {
    const path = storage.getState().sessions[sessionId]?.metadata?.path;
    if (!path) return null;
    for (const [key, def] of Object.entries(PROJECTS)) {
        if (path === def.path || path.startsWith(def.path + '/')) return key;
    }
    return path.split('/').filter(Boolean).pop() ?? null;
}

function statusOf(sessionId: string): { status: string; requests: { requestId: string; tool: string }[] } {
    const session = storage.getState().sessions[sessionId];
    if (!session) return { status: 'unknown', requests: [] };

    const requests = Object.entries(session.agentState?.requests ?? {})
        .map(([requestId, r]) => ({ requestId, tool: r.tool }));

    if (requests.length > 0) return { status: 'waiting-for-you', requests };
    if (!session.active) return { status: 'offline', requests };
    if (session.thinking) return { status: 'working', requests };
    return { status: 'idle', requests };
}

function nameOf(sessionId: string): string {
    const s = storage.getState().sessions[sessionId];
    return s?.metadata?.summary?.text?.trim() || 'Untitled';
}

export function paneAttention(sessionId: string): Attention {
    const { status } = statusOf(sessionId);
    const unread = storage.getState().unreadSessionIds.has(sessionId);
    return attentionOf(status, unread);
}

export function describeWorkspace(): WorkspaceView {
    const { tabs, activeTabId } = usePanesStore.getState();
    const activeIndex = tabs.findIndex((t) => t.id === activeTabId);

    return {
        activeTab: activeIndex === -1 ? null : activeIndex + 1,
        tabs: tabs.map((tab, i) => ({
            tab: i + 1,
            name: tabLabel(tab, i),
            active: tab.id === activeTabId,
            panes: paneNumbering(tab).map(({ number, leaf }) => {
                const { status, requests } = statusOf(leaf.sessionId);
                const unread = storage.getState().unreadSessionIds.has(leaf.sessionId);
                return {
                    pane: number,
                    sessionId: leaf.sessionId,
                    name: nameOf(leaf.sessionId),
                    project: projectOf(leaf.sessionId),
                    status,
                    unread,
                    attention: attentionOf(status, unread),
                    focused: leaf.id === tab.focusedLeafId,
                    pendingPermissions: requests,
                    loops: loopsOf(leaf.sessionId),
                    hasWiki: !!sessionWiki(leaf.sessionId),
                    charter: sessionCharter(leaf.sessionId),
                };
            }),
        })),
        background: backgroundAgentViews(),
    };
}

export function backgroundAgentViews(): BackgroundAgentView[] {
    return allAgents()
        .filter((card) => card.background && card.state !== 'archived')
        .map((card) => {
            const sessionId = card.lineage?.[card.lineage.length - 1]?.sessionId ?? '';
            const { status, requests } = sessionId ? statusOf(sessionId) : { status: 'offline', requests: [] };
            const unread = sessionId ? storage.getState().unreadSessionIds.has(sessionId) : false;
            return {
                cardId: card.id,
                name: card.name,
                sessionId,
                project: sessionId ? projectOf(sessionId) : null,
                status,
                unread,
                attention: attentionOf(status, unread),
                pendingPermissions: requests,
                loops: sessionId ? loopsOf(sessionId) : [],
                homeTabName: card.background?.homeTabName ?? null,
                charter: charterForCard(card),
            };
        });
}

function resolveTab(tabNumber?: number): { tab: Tab; index: number } | null {
    const { tabs, activeTabId } = usePanesStore.getState();
    if (tabNumber === undefined) {
        const i = tabs.findIndex((t) => t.id === activeTabId);
        return i === -1 ? null : { tab: tabs[i], index: i };
    }
    const i = tabNumber - 1;
    return tabs[i] ? { tab: tabs[i], index: i } : null;
}

function resolvePane(tabNumber?: number, paneNumber?: number) {
    const found = resolveTab(tabNumber);
    if (!found) return null;
    const numbering = paneNumbering(found.tab);
    if (numbering.length === 0) return null;
    const entry = paneNumber === undefined
        ? numbering.find((n) => n.leaf.id === found.tab.focusedLeafId) ?? numbering[0]
        : numbering[paneNumber - 1];
    return entry ? { ...found, leaf: entry.leaf, pane: entry.number } : null;
}

export function switchToTab(tabNumber: number): CommandResult {
    const found = resolveTab(tabNumber);
    if (!found) return fail(`There is no tab ${tabNumber}.`);
    usePanesStore.getState().switchTab(found.tab.id);
    routeToCurrentTarget();
    return ok(`Switched to ${tabLabel(found.tab, found.index)}.`);
}

export function focusPane(paneNumber: number, tabNumber?: number): CommandResult {
    const found = resolvePane(tabNumber, paneNumber);
    if (!found) return fail(`There is no pane ${paneNumber} there.`);
    const store = usePanesStore.getState();
    if (found.tab.id !== store.activeTabId) store.switchTab(found.tab.id);
    store.focusLeaf(found.leaf.id);
    routeToCurrentTarget();
    store.highlightPane(found.tab.id, found.leaf.id);
    return ok(`Focused pane ${found.pane}.`);
}

export function focusSession(sessionId: string): CommandResult {
    const { tabs } = usePanesStore.getState();
    for (const tab of tabs) {
        const leaf = collectLeaves(tab.root).find((l) => l.sessionId === sessionId);
        if (leaf) {
            const store = usePanesStore.getState();
            if (tab.id !== store.activeTabId) store.switchTab(tab.id);
            store.focusLeaf(leaf.id);
            routeToCurrentTarget();
            store.highlightPane(tab.id, leaf.id);
            return ok(`Focused ${nameOf(sessionId)}.`);
        }
    }
    usePanesStore.getState().openSession(sessionId);
    routeToCurrentTarget();
    return ok(`Opened ${nameOf(sessionId)}.`);
}

export function renameTab(tabNumber: number, name: string): CommandResult {
    const found = resolveTab(tabNumber);
    if (!found) return fail(`There is no tab ${tabNumber}.`);
    usePanesStore.getState().renameTab(found.tab.id, name);
    const tab = usePanesStore.getState().tabs[found.index];
    if (!name.trim()) return ok(`Tab ${found.index + 1} is back to ${tabLabel(tab, found.index)}.`);
    return ok(`Renamed tab ${found.index + 1} to ${name}.`);
}

export async function splitPane(options: {
    direction: SplitDirection | 'right' | 'down';
    tab?: number;
    pane?: number;
}): Promise<CommandResult> {
    const direction: SplitDirection =
        options.direction === 'right' ? 'row'
            : options.direction === 'down' ? 'column'
                : options.direction;

    const found = resolvePane(options.tab, options.pane);
    if (!found) return fail('I could not find that pane.');

    const store = usePanesStore.getState();
    if (found.tab.id !== store.activeTabId) store.switchTab(found.tab.id);
    usePanesStore.getState().focusLeaf(found.leaf.id);
    const started = await splitWithNewSession(direction);
    if (!started) return fail('Could not split this pane — no session to split from.');
    routeToCurrentTarget();
    const after = usePanesStore.getState();
    if (after.activeTabId && after.focusedLeafId) {
        after.highlightPane(after.activeTabId, after.focusedLeafId);
    }

    const where = direction === 'row' ? 'to the right' : 'below';
    return ok(`Split pane ${found.pane} ${where} — a new agent is starting there.`);
}

export function closePane(options: { tab?: number; pane?: number } = {}): CommandResult {
    const found = resolvePane(options.tab, options.pane);
    if (!found) return fail('I could not find that pane.');
    const leaves = paneNumbering(found.tab);
    if (leaves.length <= 1) {
        return fail('That is the last pane in the tab — close the tab instead.');
    }
    usePanesStore.getState().closeLeafAndStopSession(found.leaf.id);
    routeToCurrentTarget();
    return ok(`Closed pane ${found.pane}.`);
}

export function closeTab(tabNumber: number): CommandResult {
    const found = resolveTab(tabNumber);
    if (!found) return fail(`There is no tab ${tabNumber}.`);
    if (usePanesStore.getState().tabs.length <= 1) {
        return fail('That is the last tab, so it stays open.');
    }
    const label = tabLabel(found.tab, found.index);
    usePanesStore.getState().closeTab(found.tab.id);
    routeToCurrentTarget();
    return ok(`Closed ${label}.`);
}

const AGENT_PROVIDERS = ['claude', 'codex', 'kimi', 'gemini', 'openclaw', 'agy'] as const;
type VoiceAgentProvider = (typeof AGENT_PROVIDERS)[number];

export async function newAgent(options: {
    project: string;
    tab?: number;
    provider?: string;
    model?: string;
}): Promise<CommandResult> {
    let provider: VoiceAgentProvider | undefined;
    if (options.provider) {
        const norm = options.provider.trim().toLowerCase();
        provider = AGENT_PROVIDERS.find((a) => a === norm);
        if (!provider) return fail(`I can start: ${AGENT_PROVIDERS.join(', ')}.`);
    }
    const project = resolveProject(options.project);
    if (!project) {
        return fail(`I only know ${Object.keys(PROJECTS).join(' and ')}.`);
    }

    const machines = storage.getState().machines ?? {};
    const online = Object.values(machines).find((m) => m?.active);
    if (!online) return fail('No machine is online to run an agent.');

    const targetTab = options.tab === undefined ? undefined : resolveTab(options.tab);
    if (options.tab !== undefined && !targetTab) {
        return fail(`There is no tab ${options.tab}.`);
    }

    const result = await machineSpawnNewSession({
        machineId: online.id,
        directory: project.path,
        approvedNewDirectoryCreation: false,
        ...(provider ? { agent: provider } : {}),
        ...(options.model ? { modelMode: options.model } : {}),
    });
    if (result.type !== 'success') {
        return fail(`Could not start an agent in ${project.key}.`);
    }

    const store = usePanesStore.getState();
    store.claimSession(result.sessionId);
    await sync.refreshSessions();

    if (targetTab) {
        usePanesStore.getState().addPaneToTab(targetTab.tab.id, result.sessionId);
        routeToCurrentTarget();
        return ok(`Started a ${provider ?? 'claude'} agent in ${project.key}, tab ${targetTab.index + 1}.`, {
            sessionId: result.sessionId,
        });
    }
    usePanesStore.getState().newTab(result.sessionId);
    routeToCurrentTarget();
    const tabs = usePanesStore.getState().tabs;
    return ok(`Started a ${provider ?? 'claude'} agent in ${project.key}, tab ${tabs.length}.`, {
        sessionId: result.sessionId,
    });
}

export function listSkills(options: { tab?: number; pane?: number } = {}): CommandResult {
    const found = resolvePane(options.tab, options.pane);
    if (!found || !found.leaf.sessionId) return fail('I could not find that pane.');
    const armed = new Set(storage.getState().localSettings.sessionSkillPills?.[found.leaf.sessionId] ?? []);
    const lines = FAVORITE_SKILLS.map((sk) => `${sk.key} ${armed.has(sk.key) ? 'ON' : 'off'}`);
    return ok(`Skills for pane ${found.pane}: ${lines.join(', ')}.`);
}

export function setSkill(options: { skill: string; on: boolean; tab?: number; pane?: number }): CommandResult {
    const match = FAVORITE_SKILLS.find((sk) => sk.key.toLowerCase() === options.skill.trim().toLowerCase());
    if (!match) return fail(`I only know these skills: ${FAVORITE_SKILLS.map((sk) => sk.key).join(', ')}.`);
    const found = resolvePane(options.tab, options.pane);
    if (!found || !found.leaf.sessionId) return fail('I could not find that pane.');
    const sessionId = found.leaf.sessionId;
    const cur = storage.getState().localSettings.sessionSkillPills ?? {};
    const armed = new Set(cur[sessionId] ?? []);
    if (options.on) armed.add(match.key); else armed.delete(match.key);
    storage.getState().applyLocalSettings({ sessionSkillPills: { ...cur, [sessionId]: [...armed] } });
    revealAndHighlight(found);
    return ok(`${match.key} is now ${options.on ? 'ON' : 'off'} for pane ${found.pane}.`);
}

export async function sendToPane(options: {
    message: string;
    tab?: number;
    pane?: number;
    withSkills?: string[];
}): Promise<CommandResult> {
    if (typeof options.message !== 'string' || !options.message.trim()) {
        return fail('sendToPane needs non-empty `message` text.');
    }
    const found = resolvePane(options.tab, options.pane);
    if (!found || !found.leaf.sessionId) return fail('I could not find that pane.');
    const sessionId = found.leaf.sessionId;
    if (options.withSkills?.length) {
        for (const skill of options.withSkills) {
            const r = setSkill({ skill, on: true, tab: options.tab, pane: options.pane });
            if (!r.ok) return r;
        }
    }
    revealAndHighlight(found);
    const armed = consumeSessionSkills(sessionId);
    const outgoing = composeMessageWithSkills(options.message, armed);
    await sync.sendMessage(sessionId, outgoing, { source: 'voice' });
    return ok(`Sent to pane ${found.pane}${armed.length ? ` with skills: ${armed.join(', ')}` : ''}.`);
}

export async function stopAgent(options: { tab?: number; pane?: number } = {}): Promise<CommandResult> {
    const found = resolvePane(options.tab, options.pane);
    if (!found || !found.leaf.sessionId) return fail('I could not find that pane.');
    revealAndHighlight(found);
    await sessionAbort(found.leaf.sessionId);
    return ok(`Stopped the agent in pane ${found.pane}. The pane stays open.`);
}

export function readChat(options: { tab?: number; pane?: number; limit?: number } = {}): CommandResult {
    const found = resolvePane(options.tab, options.pane);
    if (!found) return fail('I could not find that pane.');
    revealAndHighlight(found);

    const limit = Math.min(Math.max(options.limit ?? 6, 1), 30);
    const all = storage.getState().sessionMessages[found.leaf.sessionId]?.messages ?? [];

    const text = all
        .filter((m: any) => m.kind === 'user-text' || m.kind === 'agent-text')
        .slice(0, limit)
        .reverse()
        .map((m: any) => ({
            role: m.kind === 'user-text' ? 'user' : 'agent',
            text: String(m.text ?? '').slice(0, 2000),
        }));

    if (text.length === 0) {
        return ok(`Pane ${found.pane} has no messages yet.`, { messages: [] });
    }
    return ok(`The last ${text.length} messages from pane ${found.pane}.`, { messages: text });
}

export function pendingPermissions() {
    const view = describeWorkspace();
    return view.tabs.flatMap((t) =>
        t.panes
            .filter((p) => p.pendingPermissions.length > 0)
            .map((p) => ({ tab: t.tab, pane: p.pane, name: p.name, requests: p.pendingPermissions })),
    );
}

type ResolvedLoop = { loop: Loop; found: NonNullable<ReturnType<typeof resolvePane>> };

function resolveLoop(options: { name?: string; tab?: number; pane?: number }): ResolvedLoop | { error: string } {
    const found = resolvePane(options.tab, options.pane);
    if (!found) return { error: 'I could not find that pane.' };
    const loops = loopsForSession(found.leaf.sessionId);
    if (loops.length === 0) return { error: `Pane ${found.pane} has no loops.` };
    if (!options.name) {
        if (loops.length === 1) return { loop: loops[0], found };
        return { error: `Pane ${found.pane} has ${loops.length} loops — say which one.` };
    }
    const q = options.name.trim().toLowerCase();
    const match = loops.find((l) => l.name.toLowerCase() === q)
        ?? loops.find((l) => l.name.toLowerCase().includes(q));
    if (!match) return { error: `No loop named "${options.name}" on pane ${found.pane}.` };
    return { loop: match, found };
}

function paneAddressForSession(sessionId: string): { tab: number; pane: number } | null {
    const { tabs } = usePanesStore.getState();
    for (let ti = 0; ti < tabs.length; ti++) {
        const hit = paneNumbering(tabs[ti]).find((n) => n.leaf.sessionId === sessionId);
        if (hit) return { tab: ti + 1, pane: hit.number };
    }
    return null;
}

export function listLoops(options: { tab?: number; pane?: number } = {}): CommandResult {
    if (options.tab === undefined && options.pane === undefined) {
        const loops = allLoops().map((l) => {
            const addr = paneAddressForSession(l.sessionId);
            return { tab: addr?.tab ?? null, pane: addr?.pane ?? null, agent: nameOf(l.sessionId), ...summarizeLoop(l) };
        });
        if (loops.length === 0) return ok('There are no loops running.', { loops: [] });
        return ok(`${loops.length} loop${loops.length === 1 ? '' : 's'} running.`, { loops });
    }
    const found = resolvePane(options.tab, options.pane);
    if (!found) return fail('I could not find that pane.');
    const loops = loopsOf(found.leaf.sessionId);
    if (loops.length === 0) return ok(`Pane ${found.pane} has no loops.`, { loops: [] });
    return ok(`Pane ${found.pane} has ${loops.length} loop${loops.length === 1 ? '' : 's'}.`, { loops });
}

export async function pauseLoop(options: { name?: string; tab?: number; pane?: number } = {}): Promise<CommandResult> {
    const r = resolveLoop(options);
    if ('error' in r) return fail(r.error);
    revealAndHighlight(r.found);
    await controlPause(r.loop);
    return ok(`Paused loop '${r.loop.name}'.`);
}

export async function resumeLoop(options: { name?: string; tab?: number; pane?: number } = {}): Promise<CommandResult> {
    const r = resolveLoop(options);
    if ('error' in r) return fail(r.error);
    revealAndHighlight(r.found);
    await controlResume(r.loop);
    return ok(`Resumed loop '${r.loop.name}'.`);
}

export async function cancelLoop(options: { name?: string; tab?: number; pane?: number } = {}): Promise<CommandResult> {
    const r = resolveLoop(options);
    if ('error' in r) return fail(r.error);
    revealAndHighlight(r.found);
    await controlCancel(r.loop);
    return ok(`Cancelled loop '${r.loop.name}'.`);
}

interface AgentSummary {
    id: string;
    name: string;
    charter: string;
    state: string;
    provider: string;
    project: string;
    live: boolean;
    lastActive: string;
}

function homeForCard(card: AgentCard): string | undefined {
    return storage.getState().machines[card.machineId]?.metadata?.homeDir ?? undefined;
}

function summarizeAgent(card: AgentCard, labelByPath: Map<string, string>): AgentSummary {
    return {
        id: card.id,
        name: card.name || 'Untitled',
        charter: charterFirstLine(card.charter),
        state: card.state,
        provider: card.provider,
        project: labelByPath.get(card.projectPath) ?? '',
        live: isCardLive(card),
        lastActive: formatLastActive(card),
    };
}

export function resolveAgent(
    options: { name?: string; cardId?: string },
    among?: AgentCard[],
): AgentCard | { error: string } {
    const cards = among ?? allAgents();
    if (options.cardId) {
        const byId = agentById(options.cardId);
        if (byId && (!among || cards.some((c) => c.id === byId.id))) return byId;
        return { error: `No agent with id ${options.cardId}.` };
    }
    const q = options.name?.trim();
    if (!q) return { error: 'Say which agent — by name.' };
    const lower = q.toLowerCase();
    const exact = cards.filter((c) => c.name.trim().toLowerCase() === lower);
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) {
        return { error: `More than one agent is named "${q}". Say its project or resume it from the roster.` };
    }
    const matches = searchAgents(cards, { query: q, isLive: isCardLive });
    if (matches.length === 0) return { error: `No agent matches "${q}".` };
    if (matches.length === 1) return matches[0];
    const names = matches.slice(0, 5).map((c) => c.name || 'Untitled').join(', ');
    return { error: `"${q}" matches ${matches.length} agents: ${names}. Which one?` };
}

export function findAgents(options: { query?: string } = {}): CommandResult {
    const cards = allAgents();
    const matches = searchAgents(cards, { query: options.query ?? '', isLive: isCardLive, getHome: homeForCard, includeArchived: true });
    const labelByPath = projectLabelMap(cards, homeForCard);
    const agents = matches.map((c) => summarizeAgent(c, labelByPath));
    if (agents.length === 0) {
        return options.query
            ? ok(`No agents match "${options.query}".`, { agents: [] })
            : ok('There are no agents yet.', { agents: [] });
    }
    return ok(`${agents.length} agent${agents.length === 1 ? '' : 's'}.`, { agents });
}

export async function reviveAgent(options: { name?: string; cardId?: string; provider?: AgentProvider }): Promise<CommandResult> {
    const r = resolveAgent(options);
    if ('error' in r) return fail(r.error);
    const outcome = await reviveAgentCard(r, { provider: options.provider });
    if (!outcome.ok) return fail(`Could not resume ${r.name || 'that agent'}: ${outcome.error ?? 'unknown error'}.`);
    const how = outcome.birth === 'rebirth' ? 'Reborn' : 'Resumed';
    return ok(`${how} ${r.name || 'the agent'}.`, { sessionId: outcome.sessionId, birth: outcome.birth });
}

export async function archiveAgent(options: { name?: string; cardId?: string }): Promise<CommandResult> {
    const r = resolveAgent(options);
    if ('error' in r) return fail(r.error);
    const result = await archiveAgentCard(r);
    if (!result.ok) return fail(`Could not archive ${r.name || 'that agent'}: ${result.error ?? 'unknown error'}.`);
    return ok(`Archived ${r.name || 'the agent'}.`);
}

const wikiDeps: WikiResolveDeps = {
    resolveAgent: (options, among) => resolveAgent(options, among),
    focusedSessionId: () => resolvePane()?.leaf.sessionId ?? null,
    cardForSession,
};

export function wikiSearch(options: { query: string; agent?: string }) {
    return wikiSearchVoice(options, wikiDeps);
}

export function wikiRead(options: { path: string; agent?: string }) {
    return wikiReadVoice(options, wikiDeps);
}

export function wikiList(options: { agent?: string } = {}) {
    return wikiListVoice(options, wikiDeps);
}

export const __testing = { resolveTab, resolvePane, statusOf, projectOf, resolveLoop, resolveAgent, wikiDeps };

if (typeof __DEV__ !== 'undefined' && __DEV__ && typeof globalThis !== 'undefined') {
    (globalThis as Record<string, unknown>).__sageCommands = {
        describeWorkspace,
        switchToTab,
        focusPane,
        renameTab,
        splitPane,
        closePane,
        closeTab,
        newAgent,
        listSkills,
        setSkill,
        stopAgent,
        sendToPane,
        readChat,
        pendingPermissions,
        resolveProject,
        focusSession,
        listLoops,
        pauseLoop,
        resumeLoop,
        cancelLoop,
        findAgents,
        reviveAgent,
        archiveAgent,
        wikiSearch,
        wikiRead,
        wikiList,
        diffWorkspace: (prev: unknown, next: unknown) =>
            // eslint-disable-next-line @typescript-eslint/no-var-requires
            (require('@/realtime/hooks/workspaceDiff') as typeof import('@/realtime/hooks/workspaceDiff'))
                .diffWorkspace(prev as never, next as never),
    };
}
