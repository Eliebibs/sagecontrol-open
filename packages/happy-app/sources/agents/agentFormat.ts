import { storage } from '@/sync/storage';

import type { AgentCard } from './agentsStore';

export function liveEpisodeSessionId(card: AgentCard): string | null {
    for (let i = card.lineage.length - 1; i >= 0; i--) {
        const ep = card.lineage[i];
        if (ep.endedAt === null) return ep.sessionId;
    }
    return null;
}

export function isCardLive(card: AgentCard): boolean {
    if (card.state === 'archived') return false;
    const sid = liveEpisodeSessionId(card);
    if (sid) {
        const session = storage.getState().sessions[sid];
        if (session) return !!session.active;
    }
    return card.state === 'active' || card.state === 'dormant';
}

export function isSessionRunning(card: AgentCard): boolean {
    if (card.state === 'archived') return false;
    const sid = liveEpisodeSessionId(card);
    if (!sid) return false;
    const session = storage.getState().sessions[sid];
    if (session) return !!session.active;
    return card.state === 'active';
}

export function formatLastActive(card: AgentCard, now: number = Date.now()): string {
    const ms = Date.parse(card.lastActiveAt);
    if (!ms) return '';
    const secs = Math.max(0, Math.floor((now - ms) / 1000));
    if (secs < 60) return 'just now';
    const mins = Math.floor(secs / 60);
    if (mins < 60) return `${mins}m ago`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d ago`;
    const weeks = Math.floor(days / 7);
    if (weeks < 5) return `${weeks}w ago`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months}mo ago`;
    return `${Math.floor(days / 365)}y ago`;
}
