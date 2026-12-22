import { projectLabel } from '@/agents/agentSearch';

export interface TabProjectSource {
    path?: string | null;
    homeDir?: string | null;
}

const JOINER = ' · ';

const MAX_NAMED_PROJECTS = 3;

export function projectTitle(sources: TabProjectSource[]): string {
    const seen = new Set<string>();
    const labels: string[] = [];
    for (const src of sources) {
        const path = src.path?.trim();
        if (!path) continue;
        const label = projectLabel(path, src.homeDir ?? undefined);
        if (!label || seen.has(label)) continue;
        seen.add(label);
        labels.push(label);
    }
    if (labels.length === 0) return '';
    if (labels.length <= MAX_NAMED_PROJECTS) return labels.join(JOINER);
    const shown = labels.slice(0, MAX_NAMED_PROJECTS);
    return `${shown.join(JOINER)} +${labels.length - MAX_NAMED_PROJECTS}`;
}
