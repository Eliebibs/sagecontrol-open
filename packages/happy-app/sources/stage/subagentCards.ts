import type { Message, ToolCall, ToolCallMessage } from '@/sync/typesMessage';
import { getToolActivityLabel } from '@/utils/toolDisplay';
import type { StatusState } from '@/orbit';

export interface SubagentCard {
    id: string;
    title: string;
    state: Extract<StatusState, 'working' | 'ready' | 'needsYou'>;
    detail: string;
    failed: boolean;
}

export const SUBAGENT_TOOLS = new Set(['Task', 'Agent']);
export const DEFAULT_KEEP_DONE_MS = 10 * 60_000;
export const DEFAULT_LIMIT = 3;

export function isSubagentCall(m: Message): m is ToolCallMessage {
    return m.kind === 'tool-call' && SUBAGENT_TOOLS.has(m.tool.name);
}

export function subagentTitle(tool: ToolCall, fallback: string): string {
    const d = tool.input?.description;
    if (typeof d === 'string' && d.trim()) return d.trim();
    const type = tool.input?.subagent_type;
    if (typeof type === 'string' && type.trim()) return `${type.trim()} agent`;
    return fallback;
}

export function formatSpan(ms: number): string {
    const s = Math.max(0, Math.floor(ms / 1000));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m`;
    const h = Math.floor(m / 60);
    const rem = m % 60;
    return rem ? `${h}h ${rem}m` : `${h}h`;
}

export function latestChildTool(children: readonly Message[]): ToolCall | null {
    const best: { at: number; tool: ToolCall | null } = { at: -Infinity, tool: null };
    const walk = (list: readonly Message[]) => {
        for (const m of list) {
            if (m.kind !== 'tool-call') continue;
            const at = m.tool.startedAt ?? m.createdAt;
            if (at >= best.at) { best.at = at; best.tool = m.tool; }
            if (m.children.length) walk(m.children);
        }
    };
    walk(children);
    return best.tool;
}

export function pickSubagents(
    messages: readonly Message[],
    now: number,
    labels: { task: string; done: string; failed: string },
    opts: { keepDoneMs?: number; limit?: number } = {},
): SubagentCard[] {
    const keepDoneMs = opts.keepDoneMs ?? DEFAULT_KEEP_DONE_MS;
    const limit = opts.limit ?? DEFAULT_LIMIT;
    const running: Array<{ at: number; card: SubagentCard }> = [];
    const done: Array<{ at: number; card: SubagentCard }> = [];

    for (const m of messages) {
        if (!isSubagentCall(m)) continue;
        const { tool } = m;
        const started = tool.startedAt ?? m.createdAt;
        const title = subagentTitle(tool, labels.task);
        if (tool.state === 'running') {
            const child = latestChildTool(m.children);
            const activity = child ? getToolActivityLabel(child) : '';
            const elapsed = formatSpan(now - started);
            running.push({ at: started, card: { id: m.id, title, state: 'working', detail: activity ? `${activity} · ${elapsed}` : elapsed, failed: false } });
            continue;
        }
        const ended = tool.completedAt ?? started;
        if (now - ended > keepDoneMs) continue;
        const failed = tool.state === 'error';
        done.push({ at: ended, card: {
            id: m.id, title, state: failed ? 'needsYou' : 'ready', failed,
            detail: `${failed ? labels.failed : labels.done} · ${formatSpan(ended - started)}`,
        } });
    }
    running.sort((a, b) => b.at - a.at);
    done.sort((a, b) => b.at - a.at);
    return [...running, ...done].slice(0, limit).map((x) => x.card);
}
