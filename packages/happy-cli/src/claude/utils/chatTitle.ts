export const TITLE_SOFT_MAX = 28;
export const TITLE_HARD_MAX = 32;

export const CHANGE_TITLE_DESCRIPTION =
  `Set the chat title shown in the Fleet. Rules: 2-4 words, Title Case, name the TASK (not a file path), do not include the project name (the Fleet already shows it), no quotes or punctuation, at most ${TITLE_SOFT_MAX} characters. ` +
  'Good: "Fix Login Redirect", "Pane Store Leak", "Dark Mode Toggle". ' +
  'Bad: "Working on the login redirect bug in sageControl" (too long, has project), "packages/happy-app/sources/sync.ts" (a path), "\\"Help\\"" (quoted and vague). ' +
  'Call it at the start of a chat, and again if the task changes. Over-long titles are shortened automatically.';

export const CHANGE_TITLE_INPUT_DESCRIPTION =
  `2-4 words, Title Case, the task not a file path, no project name, no quotes/punctuation, <= ${TITLE_SOFT_MAX} chars`;

export const TITLE_AND_OUTCOME_INSTRUCTION =
  `TITLE: when you start a new chat, call the mcp__happy__change_title tool with a title of 2-4 words, Title Case, naming the task (not a file path, not the project name), no quotes or punctuation, at most ${TITLE_SOFT_MAX} characters - e.g. "Fix Login Redirect", "Pane Store Leak". Call it again if the task changes or the title is too generic. ` +
  'OUTCOME: when you complete a task or a turn\'s goal, call mcp__happy__update_digest and make the FIRST LINE of the digest a one-sentence outcome in plain English, at most 100 characters, past tense, saying what changed or what you found - e.g. "Fixed the login redirect; tests green." or "Found the leak in PaneStore; fix proposed, not applied." The app shows that first line in the inbox, so never open with a heading or "Finished".';

export function normalizeChatTitle(raw: string): string {
  let t = String(raw ?? '').replace(/\s+/g, ' ').trim();
  const quote = /^["'`“”‘’]+|["'`“”‘’]+$/g;
  t = t.replace(quote, '').trim();
  if (/[\\/]/.test(t)) {
    const segs = t.split(/[\\/]+/).filter(Boolean);
    t = (segs[segs.length - 1] ?? t).trim();
  }
  if (t.length > TITLE_HARD_MAX) {
    const cut = t.slice(0, TITLE_HARD_MAX + 1);
    const sp = cut.lastIndexOf(' ');
    t = (sp > 0 ? cut.slice(0, sp) : t.slice(0, TITLE_HARD_MAX)).replace(/[\s,;:.\-]+$/, '');
  }
  return t;
}
