import * as React from 'react';
import { View } from 'react-native';

import { OrbitRow, OrbitText, StatusGlyph, StatusWord, statusLabel } from '@/orbit';
import { storage } from '@/sync/storage';
import { usePanesStore } from '@/panes/panesStore';
import { matchSnippet, projectLabelMap } from '@/agents/agentSearch';
import { nameScore, searchFleet } from '@/agents/homeSearch';
import { previewSessionId, recentTranscriptText } from '@/agents/guild';
import { RevivePicker } from '@/agents/RevivePicker';
import { reviveAgentCard } from '@/agents/agentControl';
import { useAllAgents, type AgentCard, type AgentProvider } from '@/agents/agentsStore';
import { t } from '@/text';
import { rowSubtitle, type FleetRow } from './fleetList';
import { useOpenAgent, useOpenHiddenAgent } from './usePhoneFleet';

function homeForCard(card: AgentCard): string | undefined {
    return storage.getState().machines[card.machineId]?.metadata?.homeDir ?? undefined;
}

export function SearchResults({ query, rows, hidden, cardBySession }: {
    query: string;
    rows: FleetRow[];
    hidden: FleetRow[];
    cardBySession: ReadonlyMap<string, AgentCard>;
}) {
    const cards = useAllAgents();
    const tabs = usePanesStore((s) => s.tabs);
    const sessionMessages = storage((s) => s.sessionMessages);
    const openAgent = useOpenAgent();
    const openHidden = useOpenHiddenAgent();
    const [reviving, setReviving] = React.useState<AgentCard | null>(null);

    const texts = React.useMemo(() => {
        const out: Record<string, string> = {};
        for (const card of cards) {
            const sid = previewSessionId(card);
            const transcript = sid ? sessionMessages[sid] : undefined;
            if (transcript) out[card.id] = recentTranscriptText(transcript.messages);
        }
        return out;
    }, [cards, sessionMessages]);
    const all = React.useMemo(() => [...rows, ...hidden], [rows, hidden]);
    const results = React.useMemo(
        () => searchFleet({ query, rows: all, cards, cardBySession, texts, getHome: homeForCard }),
        [query, all, cards, cardBySession, texts],
    );
    const labels = React.useMemo(() => projectLabelMap(cards, homeForCard), [cards]);
    const hiddenIds = React.useMemo(() => new Set(hidden.map((r) => r.sessionId)), [hidden]);

    const why = (card: AgentCard | null, shownName: string): string | undefined => {
        if (!card || nameScore(shownName, query) > 0) return undefined;
        const snippet = matchSnippet(card, query, texts[card.id]);
        return snippet && snippet.source !== 'name' ? snippet.text : undefined;
    };

    const revive = async (card: AgentCard, provider: AgentProvider, targetTabId: string) => {
        setReviving(null);
        await reviveAgentCard(card, { provider, targetTabId });
    };

    if (results.length === 0) {
        return <OrbitText variant="body" tone="soft" style={{ paddingHorizontal: 12 }}>{t('phone.noResults')}</OrbitText>;
    }
    return (
        <View>
            {results.map((r) => r.kind === 'row' ? (
                <OrbitRow
                    key={`s:${r.id}`}
                    leading={<StatusGlyph state={r.row.state} />}
                    title={r.row.name}
                    subtitle={why(r.card, `${r.row.name} ${r.row.project}`) ?? rowSubtitle(r.row.project, statusLabel(r.row.state), '')}
                    onPress={() => (hiddenIds.has(r.id) ? openHidden(r.row.tabId, r.id) : openAgent(r.row.tabId, r.row.leafId, r.id))}
                />
            ) : (
                <OrbitRow
                    key={`c:${r.id}`}
                    leading={<StatusGlyph state="off" />}
                    title={r.card.name || t('sidebar.untitledAgent')}
                    subtitle={why(r.card, r.card.name) ?? (labels.get(r.card.projectPath) || undefined)}
                    trailing={<StatusWord state="off" />}
                    onPress={() => setReviving(r.card)}
                />
            ))}
            {reviving ? (
                <RevivePicker card={reviving} tabs={tabs} onCancel={() => setReviving(null)} onConfirm={revive} />
            ) : null}
        </View>
    );
}
