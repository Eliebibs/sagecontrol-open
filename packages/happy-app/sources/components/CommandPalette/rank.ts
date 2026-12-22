import type { Command, CommandSection } from './types';

export const TIER_PREFIX = 300;
export const TIER_WORD = 200;
export const TIER_SUBSTRING = 100;
const TITLE_BONUS = 60;
const WHOLE_PREFIX_BONUS = 40;
const RECENT_BOOST = 40;
const RECENT_STEP = 6;

function isAlnum(code: number): boolean {
    return (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code > 127;
}

export function scoreToken(token: string, text: string): number | null {
    const q = token.toLowerCase();
    if (!q) return 0;
    const s = text.toLowerCase();
    let best: number | null = null;
    let from = 0;
    for (;;) {
        const at = s.indexOf(q, from);
        if (at < 0) break;
        let tier = TIER_SUBSTRING;
        if (at === 0) tier = TIER_PREFIX;
        else if (!isAlnum(s.charCodeAt(at - 1))) tier = TIER_WORD;
        const score = tier - Math.min(at, 50) * 0.5;
        if (best === null || score > best) best = score;
        if (tier === TIER_PREFIX) break;
        from = at + 1;
    }
    return best;
}

export function scoreCommand(query: string, command: Pick<Command, 'title' | 'subtitle' | 'keywords'>): number | null {
    const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (tokens.length === 0) return 0;
    let total = 0;
    for (const token of tokens) {
        const inTitle = scoreToken(token, command.title);
        const inSubtitle = command.subtitle ? scoreToken(token, command.subtitle) : null;
        const inKeywords = command.keywords ? scoreToken(token, command.keywords) : null;
        const candidates = [
            inTitle === null ? null : inTitle + TITLE_BONUS,
            inSubtitle,
            inKeywords === null ? null : inKeywords - 20,
        ].filter((v): v is number => v !== null);
        if (candidates.length === 0) return null;
        total += Math.max(...candidates);
    }
    let score = total / tokens.length;
    if (command.title.toLowerCase().startsWith(query.trim().toLowerCase())) score += WHOLE_PREFIX_BONUS;
    return score;
}

export function rankCommands(query: string, commands: Command[], recentIds: readonly string[] = []): Command[] {
    const scored: { command: Command; score: number; index: number }[] = [];
    commands.forEach((command, index) => {
        const base = scoreCommand(query, command);
        if (base === null) return;
        const recent = recentIds.indexOf(command.id);
        const boost = recent < 0 ? 0 : Math.max(0, RECENT_BOOST - recent * RECENT_STEP);
        scored.push({ command, score: base + boost, index });
    });
    scored.sort((a, b) => b.score - a.score || a.index - b.index);
    return scored.map((entry) => entry.command);
}

function sectionId(title: string): string {
    return title.toLowerCase().replace(/\s+/g, '-');
}

export function groupRanked(ranked: Command[]): CommandSection[] {
    const sections: CommandSection[] = [];
    const byTitle = new Map<string, CommandSection>();
    for (const command of ranked) {
        let section = byTitle.get(command.group);
        if (!section) {
            section = { id: sectionId(command.group), title: command.group, commands: [] };
            byTitle.set(command.group, section);
            sections.push(section);
        }
        section.commands.push(command);
    }
    return sections;
}

export function buildSections(args: {
    commands: Command[];
    query: string;
    recentIds: readonly string[];
    recentLabel: string;
    needsYouGroup: string;
}): CommandSection[] {
    const { commands, recentLabel, needsYouGroup } = args;
    const query = args.query.trim();
    const visible = commands.filter((c) => (c.minQuery ?? 0) <= query.length);
    if (query) return groupRanked(rankCommands(query, visible, args.recentIds));

    const byId = new Map(visible.map((c) => [c.id, c] as const));
    const recent = args.recentIds
        .map((id) => byId.get(id))
        .filter((c): c is Command => !!c)
        .slice(0, 5);
    const recentSet = new Set(recent.map((c) => c.id));
    const rest = visible.filter((c) => !recentSet.has(c.id));
    const sections = groupRanked(rest);
    const needs = sections.find((s) => s.title === needsYouGroup);
    const ordered = needs ? [needs, ...sections.filter((s) => s !== needs)] : sections;
    if (recent.length === 0) return ordered;
    return [{ id: sectionId(recentLabel), title: recentLabel, commands: recent }, ...ordered];
}
