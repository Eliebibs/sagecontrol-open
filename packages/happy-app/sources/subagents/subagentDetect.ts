import type { Message } from '@/sync/typesMessage';

const SUBAGENT_TOOL_NAMES: ReadonlySet<string> = new Set(['Task', 'Agent']);

export type RunningSubagent = {
    id: string;
    name: string | null;
    description: string | null;
    prompt: string;
    startedAt: number;
};

export function detectRunningSubagents(messages: Message[], sessionWorking: boolean = true): RunningSubagent[] {
    if (!sessionWorking) return [];
    const running: RunningSubagent[] = [];
    for (const m of messages) {
        if (m.kind !== 'tool-call') continue;
        if (!SUBAGENT_TOOL_NAMES.has(m.tool.name)) continue;
        if (m.tool.state !== 'running') continue;
        if (m.tool.completedAt || m.tool.result !== undefined) continue;
        const input = m.tool.input ?? {};
        const name = typeof input.name === 'string' && input.name.trim()
            ? input.name.trim()
            : typeof input.subagent_type === 'string' && input.subagent_type.trim()
                ? input.subagent_type.trim()
                : null;
        running.push({
            id: m.id,
            name,
            description: typeof input.description === 'string' ? input.description : m.tool.description,
            prompt: typeof input.prompt === 'string' ? input.prompt : '',
            startedAt: m.tool.startedAt ?? m.createdAt,
        });
    }
    return running;
}

export function oldestSubagentStartedAt(running: RunningSubagent[]): number | null {
    if (running.length === 0) return null;
    let oldest = running[0].startedAt;
    for (const s of running) {
        if (s.startedAt < oldest) oldest = s.startedAt;
    }
    return oldest;
}

export function subagentDurationText(startedAt: number, now: number): string {
    const s = Math.max(0, Math.floor((now - startedAt) / 1000));
    if (s < 60) return `${s}s`;
    const m = Math.floor(s / 60);
    if (m < 60) return `${m}m ${s % 60}s`;
    return `${Math.floor(m / 60)}h ${m % 60}m`;
}
