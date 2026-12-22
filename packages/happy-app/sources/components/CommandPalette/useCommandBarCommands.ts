import * as React from 'react';
import { router } from 'expo-router';
import { Modal } from '@/modal';
import { t } from '@/text';
import { storage } from '@/sync/storage';
import { usePanesStore, tabLabel } from '@/panes/panesStore';
import { navigateToWorkspacePane } from '@/panes/pane-navigation';
import { focusSession } from '@/panes/commands';
import { openBrowserPane } from '@/browser/openBrowserPane';
import { openDocPane } from '@/docs/openDocPane';
import { openFeedback } from '@/feedback/feedbackController';
import { projectLabel, projectLabelMap } from '@/agents/agentSearch';
import { useAllAgents } from '@/agents/agentsStore';
import { isCardLive } from '@/agents/agentFormat';
import { useFleetAttention } from '@/components/fleetAttention';
import { useFleetAgents } from '@/fleet/useFleet';
import { formatShortcut, GLOBAL_SHORTCUTS, type ShortcutModifier } from '@/keyboard/shortcuts';
import { statusLabel } from '@/orbit/status';
import { Command } from './types';
import { NEEDS_YOU_GROUP_KEY } from './useCommandPalette';
import { jumpToNextDecision, focusedSessionId, stopFocusedAgent } from './commandActions';
import { toggleInspector } from './inspectorState';

export interface CommandBarEnv {
    logout: () => void | Promise<void>;
    modifier: ShortcutModifier;
    browserSafe: boolean;
}

export function useCommandBarCommands(env: CommandBarEnv): Command[] {
    const { logout, modifier, browserSafe } = env;
    const tabs = usePanesStore((s) => s.tabs);
    const sessions = storage((s) => s.sessions);
    storage((s) => s.unreadSessionIds);
    const cards = useAllAgents();
    const fleet = useFleetAttention();
    const fleetAgents = useFleetAgents();
    const focusedId = focusedSessionId();

    return React.useMemo((): Command[] => {
        const chord = (key: string) => formatShortcut(modifier, key, browserSafe);
        const fleetChord = GLOBAL_SHORTCUTS.find((s) => s.id === 'toggleSidebar')?.keyLabel ?? '\\';
        const groups = {
            needsYou: t(NEEDS_YOU_GROUP_KEY),
            agents: t('commandBar.groups.agents'),
            spaces: t('commandBar.groups.spaces'),
            pastAgents: t('commandBar.groups.pastAgents'),
            actions: t('commandBar.groups.actions'),
            goTo: t('commandBar.groups.goTo'),
            system: t('commandBar.groups.system'),
        };
        const cmds: Command[] = [];

        const needsIds = new Set(fleet.needsYou.map((e) => e.sessionId));
        const needsRank = new Map(fleet.needsYou.map((e, i) => [e.sessionId, i] as const));
        const ordered = [...fleetAgents].sort((a, b) => {
            const an = needsRank.get(a.sessionId);
            const bn = needsRank.get(b.sessionId);
            if (an !== undefined || bn !== undefined) return (an ?? Infinity) - (bn ?? Infinity);
            return b.lastActivity - a.lastActivity;
        });
        const fleetSessions = ordered.map((agent) => agent.sessionId);
        for (const agent of ordered) {
            const project = agent.projectPath ? projectLabel(agent.projectPath) : '';
            cmds.push({
                id: `agent:${agent.sessionId}`,
                title: agent.name,
                subtitle: [project, statusLabel(agent.state)].filter(Boolean).join(' · '),
                group: needsIds.has(agent.sessionId) ? groups.needsYou : groups.agents,
                leading: { kind: 'status', state: agent.state },
                action: () => { focusSession(agent.sessionId); },
            });
        }

        if (tabs.length > 1) {
            tabs.forEach((tab, index) => {
                cmds.push({
                    id: `space:${tab.id}`,
                    title: t('commandBar.switchTo', { name: tabLabel(tab, index) }),
                    group: groups.spaces,
                    leading: { kind: 'icon', icon: 'split' },
                    action: () => { navigateToWorkspacePane(router as never, tab.id); },
                });
            });
        }

        const liveSessionIds = new Set(fleetSessions);
        const labels = projectLabelMap(cards, (card) => storage.getState().machines[card.machineId]?.metadata?.homeDir ?? undefined);
        for (const card of cards) {
            if (isCardLive(card)) continue;
            const live = card.lineage.find((ep) => ep.endedAt === null)?.sessionId;
            if (live && liveSessionIds.has(live)) continue;
            cmds.push({
                id: `card:${card.id}`,
                title: card.name || t('sidebar.untitledAgent'),
                subtitle: t('commandBar.pastAgentSubtitle', { project: labels.get(card.projectPath) ?? card.projectPath }),
                group: groups.pastAgents,
                leading: { kind: 'status', state: 'off' },
                keywords: card.charter,
                minQuery: 2,
                action: () => { router.push({ pathname: '/guild', params: { revive: card.id } } as never); },
            });
        }

        cmds.push({
            id: 'new-agent',
            title: t('commandBar.commands.newAgent'),
            group: groups.actions,
            leading: { kind: 'icon', icon: 'plus' },
            kbd: chord('N'),
            keywords: 'start create session',
            action: () => { router.navigate('/new'); },
        });
        if (fleet.needsYou.length > 0) {
            cmds.push({
                id: 'next-decision',
                title: t('commandBar.commands.nextDecision'),
                group: groups.actions,
                leading: { kind: 'status', state: 'needsYou' },
                kbd: chord('↑'),
                keywords: 'approve allow deny permission',
                action: () => { jumpToNextDecision(); },
            });
        }
        if (focusedId && sessions[focusedId]?.thinking) {
            cmds.push({
                id: 'stop-agent',
                title: t('commandBar.commands.stopAgent'),
                group: groups.actions,
                leading: { kind: 'icon', icon: 'stop' },
                kbd: chord('.'),
                keywords: 'abort interrupt cancel',
                action: () => { void stopFocusedAgent(); },
            });
        }
        cmds.push(
            {
                id: 'toggle-inspector',
                title: t('commandBar.commands.toggleInspector'),
                group: groups.actions,
                leading: { kind: 'icon', icon: 'inspector' },
                kbd: chord('I'),
                keywords: 'changes files info usage panel',
                action: () => { toggleInspector(); },
            },
            {
                id: 'toggle-fleet',
                title: t('commandBar.commands.toggleFleet'),
                group: groups.actions,
                leading: { kind: 'icon', icon: 'sidebar' },
                kbd: chord(fleetChord),
                keywords: 'sidebar rail collapse',
                action: () => {
                    const { localSettings, applyLocalSettings } = storage.getState();
                    applyLocalSettings({ sidebarCollapsed: !localSettings.sidebarCollapsed });
                },
            },
            {
                id: 'open-browser',
                title: t('commandBar.commands.openBrowser'),
                group: groups.actions,
                leading: { kind: 'icon', icon: 'browser' },
                action: () => {
                    const result = openBrowserPane();
                    if (!result.ok && result.error) Modal.alert(t('commandBar.commands.openBrowser'), result.error);
                },
            },
            {
                id: 'open-docs',
                title: t('commandBar.commands.openDocs'),
                group: groups.actions,
                leading: { kind: 'icon', icon: 'doc' },
                keywords: 'markdown sagemd',
                action: () => {
                    const result = openDocPane();
                    if (!result.ok && result.error) Modal.alert(t('commandBar.commands.openDocs'), result.error);
                },
            },
            {
                id: 'loops',
                title: t('commandBar.commands.loops'),
                group: groups.goTo,
                leading: { kind: 'icon', icon: 'loop' },
                keywords: 'recurring scheduled',
                action: () => { router.push('/loops'); },
            },
            {
                id: 'past-agents',
                title: t('commandBar.commands.pastAgents'),
                group: groups.goTo,
                leading: { kind: 'icon', icon: 'archive' },
                keywords: 'guild roster resume revive',
                action: () => { router.push('/guild'); },
            },
            {
                id: 'machines',
                title: t('commandBar.commands.machines'),
                group: groups.goTo,
                leading: { kind: 'icon', icon: 'machine' },
                keywords: 'daemon host computer',
                action: () => { router.push('/settings'); },
            },
            {
                id: 'you',
                title: t('commandBar.commands.you'),
                group: groups.goTo,
                leading: { kind: 'icon', icon: 'you' },
                kbd: chord(','),
                keywords: 'settings preferences account',
                action: () => { router.push('/settings'); },
            },
            {
                id: 'send-feedback',
                title: t('commandBar.commands.sendFeedback'),
                group: groups.system,
                leading: { kind: 'icon', icon: 'send' },
                action: () => { void openFeedback(); },
            },
            {
                id: 'agent-lb',
                title: t('commandBar.commands.agentLb'),
                group: groups.system,
                leading: { kind: 'icon', icon: 'usage' },
                keywords: 'load balancer accounts quota',
                action: () => {
                    const { AgentLBDialog } = require('@/agent-lb/AgentLBDialog') as typeof import('@/agent-lb/AgentLBDialog');
                    Modal.show({ component: AgentLBDialog } as never);
                },
            },
            {
                id: 'sign-out',
                title: t('commandBar.commands.signOut'),
                group: groups.system,
                leading: { kind: 'icon', icon: 'back' },
                action: async () => { await logout(); },
            },
        );
        if (__DEV__) {
            cmds.push({
                id: 'dev-menu',
                title: t('commandBar.commands.devMenu'),
                group: groups.system,
                leading: { kind: 'icon', icon: 'terminal' },
                action: () => { router.push('/dev'); },
            });
        }
        return cmds;
    }, [tabs, sessions, cards, fleet, fleetAgents, focusedId, modifier, browserSafe, logout]);
}
