import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { query } from '@/claude/sdk';
import { configuration } from '@/configuration';
import { logger } from '@/ui/logger';
import { assertSubscriptionRouting } from '@/claude/subscription-preflight';

export const AUTO_NAME_MAX_CHARS = 72;
export const AUTO_TAGS_CAP = 12;

export type CharterSummary = { charter: string; digest: string; name?: string; tags?: string[] };

export function buildSummarizePrompt(input: {
  name: string; projectPath: string;
  firstUserPrompt: string; tail: string;
  existingCharter: string; existingDigest: string;
  existingTags?: string[];
  nameIsAuto?: boolean;
}): string {
  return [
    'You maintain the identity card of a coding agent. From the transcript excerpt below, write:',
    '- "charter": 1-2 sentences, present tense — what this agent owns / was asked to do.',
    '- "digest": 5-10 short lines — owns / did / open threads. Concrete, no filler.',
    '- "tags": 6-12 lowercase search keywords — the subject, the systems and the synonyms a person would type when looking for this agent (e.g. "search", "ranking", "index", "query"). No generic words like "code" or "agent".',
    input.nameIsAuto
      ? '- "name": a specific title under 60 characters naming the SUBJECT this agent is the master of (e.g. "Email deliverability & sender reputation"), not what it did today. Keep the current name if it already does that.'
      : '',
    '',
    `Reply with ONLY a JSON object: {"charter": "...", "digest": "...", "tags": ["..."]${input.nameIsAuto ? ', "name": "..."' : ''}} — charter/digest single strings (digest uses \\n between lines), no prose, no fence.`,
    '',
    `Agent name: ${input.name}`,
    `Project: ${input.projectPath}`,
    input.existingCharter ? `Current charter (refresh only if clearly better): ${input.existingCharter}` : '',
    input.existingDigest ? `Previous digest (carry forward still-open threads): ${input.existingDigest}` : '',
    input.existingTags?.length ? `Current tags: ${input.existingTags.join(', ')}` : '',
    '',
    `Original mission (first prompt): ${input.firstUserPrompt}`,
    '',
    'Transcript excerpt (most recent last):',
    input.tail,
  ].filter((l) => l !== '').join('\n');
}

function coerceText(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && value.every((v) => typeof v === 'string')) return value.join('\n');
  return null;
}

function coerceTags(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of value) {
    if (typeof v !== 'string') continue;
    const tag = v.trim().toLowerCase().replace(/\s+/g, ' ');
    if (!tag || tag.length > 32 || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= AUTO_TAGS_CAP) break;
  }
  return out.length > 0 ? out : undefined;
}

export function parseSummaryResponse(text: string): CharterSummary | null {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) return null;
  try {
    const parsed = JSON.parse(match[0]) as { charter?: unknown; digest?: unknown; name?: unknown; tags?: unknown };
    const charter = coerceText(parsed.charter)?.trim();
    const digest = coerceText(parsed.digest)?.trim();
    if (!charter || !digest) return null;
    const name = typeof parsed.name === 'string' ? parsed.name.trim().replace(/\s+/g, ' ').slice(0, AUTO_NAME_MAX_CHARS) : '';
    const tags = coerceTags(parsed.tags);
    return { charter, digest, ...(name ? { name } : {}), ...(tags ? { tags } : {}) };
  } catch {
    return null;
  }
}

export async function summarizeWithHaiku(prompt: string): Promise<string | null> {
  try {
    await assertSubscriptionRouting();
    const cwd = join(configuration.happyHomeDir, 'charter-scratch');
    mkdirSync(cwd, { recursive: true });
    const q = query({
      prompt,
      options: {
        cwd,
        model: 'haiku',
        maxTurns: 1,
        permissionMode: 'default',
        disallowedTools: ['Bash', 'Edit', 'Write', 'Read', 'Glob', 'Grep', 'WebFetch', 'WebSearch', 'Task'],
        customSystemPrompt: 'You write concise JSON summaries. Reply with only the requested JSON object.',
      },
    });
    for await (const message of q) {
      if (message.type === 'result') {
        return message.subtype === 'success' ? message.result : null;
      }
    }
    return null;
  } catch (error) {
    logger.debug('[CHARTER] summarizeWithHaiku failed:', error);
    return null;
  }
}
