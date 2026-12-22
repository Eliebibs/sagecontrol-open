import { basename } from 'node:path';
import type { AgentCard, AgentWorkspaceFacet } from '@slopus/happy-wire';

export const IMMORTAL_CONTRACT_PROMPT = [
  '[The user marked you IMMORTAL — you are now a long-lived agent]',
  '',
  'This is a promotion with obligations. You persist across restarts: your session will be revived automatically if it dies, and you stay pinned in the Resume roster. In exchange, your memory must survive a cold rebirth, because one day it will be all you have.',
  '',
  'Do these now, in order:',
  '1. Call `update_charter` with 1-3 sentences: the surface you own. This is your identity across every future episode.',
  '2. Start your wiki and call `register_wiki` with its path. Default `wiki/` at your project root — but if this project already has a `wiki/` owned by someone else, do NOT claim it: keep your pages in a scoped subfolder (`wiki/<your-domain>/`) and register THAT. Every page you own lives inside your registered root; if pages you maintain live elsewhere, move them in and update the references. Inside your root: `AGENTS.md` (your standards: update before you add, kill stale content, [[wikilinks]], lowercase-kebab-case, one-line summary per page) and `index.md` (catalogs every page, updated on every change).',
  '3. Keep `update_digest` current — owns / did / open threads — before you go quiet. A cold rebirth injects that digest as your opening context.',
  '',
  'Until you have both a charter and a registered wiki, the user sees you as "pending" rather than ready: the system will not claim you have durable memory that you do not actually have.',
].join('\n');

export function autoCanWriteCharter(card: AgentCard): boolean {
  return !card.charter.trim() || card.charterSource === 'auto';
}
export function autoCanWriteDigest(card: AgentCard): boolean {
  return !card.digest.trim() || card.digestSource === 'auto';
}
export function autoCanWriteName(card: AgentCard): boolean {
  if (!card.name.trim()) return true;
  if (card.nameSource) return card.nameSource === 'auto';
  return card.name === basename(card.projectPath || '');
}
export function autoCanWriteTags(card: AgentCard): boolean {
  return card.tags.length === 0 || card.tagsSource !== 'agent';
}

export function immortalStatusFor(card: AgentCard): 'pending' | 'ready' {
  const hasCharter = Boolean(card.charter?.trim());
  const hasWiki = Boolean(card.wiki?.path);
  return hasCharter && hasWiki ? 'ready' : 'pending';
}

export function withImmortalStatus(card: AgentCard): AgentCard {
  if (!card.immortal) return card;
  const status = immortalStatusFor(card);
  return status === card.immortal.status ? card : { ...card, immortal: { ...card.immortal, status } };
}

export function workspaceContext(workspace: AgentWorkspaceFacet): string {
  return [
    `[You are in the "${workspace.name}" workspace]`,
    `Its shared folder is \`${workspace.path}\`. Every agent in this workspace uses it:`,
    '- `CHARTER.md` is what this workspace is for and how its agents work. Read it now and follow it from here on.',
    '- `BOARD.md` is the context board: current state, decisions, who is doing what. Read it now, and update it whenever something changes that the other agents need to know.',
    '- `wiki/` holds longer-lived knowledge. Add or update a page instead of working something out twice.',
    'You keep working from the repo as before. Reply with one line once you have read the charter and the board.',
  ].join('\n');
}

export function buildRebirthContext(card: AgentCard): string {
  const charter = card.charter?.trim() || '(no charter was recorded)';
  const digest = card.digest?.trim() || '(no digest was recorded)';
  return [
    `[You are being revived — agent "${card.name}"]`,
    `This is a fresh session (cold rebirth: your prior transcript could not be resumed), but you are the SAME agent that owned this work before. Pick up where you left off. Your prior state:`,
    '',
    `## Charter (what you own)`,
    charter,
    '',
    `## Digest (state of your work — owns / did / open threads)`,
    digest,
    '',
    `Continue from the open threads above. Update your digest (update_digest) as you make progress.`,
    ...(card.immortal
      ? ['', 'You are an IMMORTAL agent: keep your charter, wiki and digest current — they are what let you come back as yourself.']
      : []),
    ...(card.workspace ? ['', workspaceContext(card.workspace)] : []),
  ].join('\n');
}
