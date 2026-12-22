import { agentRowIdentity, cardNameForSession } from '@/components/fleetAttention';
import { projectLabel } from '@/agents/agentSearch';
import { agentsStore } from '@/agents/agentsStore';
import type { Session } from '@/sync/storageTypes';
import { pathBasename } from './headerModel';

export function useAgentName(session: Session): { name: string; project: string } {
    agentsStore((s) => s.cards);
    const path = session.metadata?.path ?? '';
    const project = path ? projectLabel(path, session.metadata?.homeDir ?? undefined) : '';
    const identity = agentRowIdentity({
        cardName: cardNameForSession(session.id, pathBasename(path)),
        summary: session.metadata?.summary?.text,
        project,
    });
    return { name: identity.name, project };
}
