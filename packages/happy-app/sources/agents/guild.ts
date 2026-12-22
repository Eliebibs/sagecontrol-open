import type { AgentCard } from './agentsStore';
import type { Message } from '@/sync/typesMessage';
import type { Attention } from '@/panes/commands';
import type { AgentStatusDotKind } from '@/components/AgentStatusDot';

export interface GuildShelf {
    label: string;
    cards: AgentCard[];
    live: number;
}

export function groupByRepo(
    cards: AgentCard[],
    labelFor: (card: AgentCard) => string,
    isRunning: (card: AgentCard) => boolean,
): GuildShelf[] {
    const byLabel = new Map<string, AgentCard[]>();
    for (const card of cards) {
        const label = labelFor(card);
        const bucket = byLabel.get(label);
        if (bucket) bucket.push(card); else byLabel.set(label, [card]);
    }
    const activeAt = (card: AgentCard) => Date.parse(card.lastActiveAt) || 0;
    const shelves: GuildShelf[] = [];
    for (const [label, bucket] of byLabel) {
        bucket.sort((a, b) => {
            const ra = isRunning(a) ? 0 : 1;
            const rb = isRunning(b) ? 0 : 1;
            if (ra !== rb) return ra - rb;
            const dt = activeAt(b) - activeAt(a);
            if (dt !== 0) return dt;
            return a.name.localeCompare(b.name);
        });
        shelves.push({ label, cards: bucket, live: bucket.filter(isRunning).length });
    }
    const newest = (shelf: GuildShelf) => Math.max(...shelf.cards.map(activeAt));
    return shelves.sort((a, b) => newest(b) - newest(a) || a.label.localeCompare(b.label));
}

export function previewSessionId(card: AgentCard): string | null {
    for (let i = card.lineage.length - 1; i >= 0; i--) {
        if (card.lineage[i].endedAt === null) return card.lineage[i].sessionId;
    }
    return card.lineage[card.lineage.length - 1]?.sessionId ?? null;
}

export interface PreviewLine {
    role: 'you' | 'agent';
    text: string;
}

function plain(text: string): string {
    return text
        .replace(/```[\s\S]*?```/g, ' [code] ')
        .replace(/`([^`]*)`/g, '$1')
        .replace(/!\[[^\]]*\]\([^)]*\)/g, ' [image] ')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/^\s{0,3}(#{1,6}|>|[-*+]|\d+\.)\s+/gm, '')
        .replace(/[*_~]{1,3}([^*_~]+)[*_~]{1,3}/g, '$1')
        .replace(/\s+/g, ' ')
        .trim();
}

export function previewLines(messages: readonly Message[], count: number): PreviewLine[] {
    const ordered = [...messages].sort((a, b) => a.createdAt - b.createdAt);
    const lines: PreviewLine[] = [];
    let toolRun = 0;
    const flushTools = () => {
        if (toolRun > 0) {
            lines.push({ role: 'agent', text: toolRun === 1 ? 'ran 1 tool' : `ran ${toolRun} tools` });
            toolRun = 0;
        }
    };
    for (const message of ordered) {
        if (message.kind === 'tool-call') { toolRun += 1; continue; }
        if (message.kind === 'agent-event') continue;
        flushTools();
        if (message.kind === 'user-text') {
            const text = plain(message.displayText ?? message.text);
            if (text) lines.push({ role: 'you', text });
        } else if (message.kind === 'agent-text' && !message.isThinking) {
            const text = plain(message.text);
            if (text) lines.push({ role: 'agent', text });
        }
    }
    flushTools();
    return lines.slice(-count);
}

export function recentTranscriptText(messages: readonly Message[], maxChars = 6000): string {
    const ordered = [...messages].sort((a, b) => a.createdAt - b.createdAt);
    const parts: string[] = [];
    for (const message of ordered) {
        if (message.kind === 'user-text') parts.push(plain(message.displayText ?? message.text));
        else if (message.kind === 'agent-text' && !message.isThinking) parts.push(plain(message.text));
    }
    const joined = parts.filter(Boolean).join('\n');
    return joined.length > maxChars ? joined.slice(joined.length - maxChars) : joined;
}

export interface CardStatus {
    kind: AgentStatusDotKind;
    label: string;
    hot: boolean;
}

export function cardStatus(input: {
    running: boolean;
    thinking: boolean;
    attention: Attention;
    state: AgentCard['state'];
}): CardStatus {
    if (input.attention === 'blocked') return { kind: 'blocked', label: 'needs you', hot: true };
    if (input.attention === 'unread') return { kind: 'unread', label: 'replied — unread', hot: true };
    if (input.running && input.thinking) return { kind: 'working', label: 'working…', hot: true };
    if (input.running) return { kind: 'none', label: 'live · idle', hot: false };
    if (input.state === 'archived') return { kind: 'none', label: 'archived', hot: false };
    return { kind: 'none', label: 'dormant', hot: false };
}
