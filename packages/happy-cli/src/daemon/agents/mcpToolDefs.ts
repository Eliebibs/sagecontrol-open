import { z } from 'zod';

export const AGENT_TOOL_NAMES = ['update_charter', 'update_digest', 'register_wiki', 'raise_alert'] as const;

export type AgentToolName = (typeof AGENT_TOOL_NAMES)[number];

export const agentToolInputSchemas = {
  update_charter: {
    charter: z
      .string()
      .describe(
        'What this agent owns — set ONCE, early, when you understand your mission. 1-3 sentences: the surface you are responsible for.',
      ),
  },
  update_digest: {
    digest: z
      .string()
      .describe(
        'Rolling "state of my work". FIRST LINE = one-sentence outcome, plain English, past tense, <= 100 chars (e.g. "Fixed the login redirect; tests green."); the app shows that line in the inbox. Then 5-10 lines: what you own / what you did / open threads. Update it before you go quiet (session close/dormancy) and at natural checkpoints. This is what a future revival of you reads first.',
      ),
  },
  register_wiki: {
    path: z
      .string()
      .describe(
        'Folder holding your wiki, RELATIVE to your project root — normally "wiki". Must stay inside the project root (no absolute paths, no "..").',
      ),
  },
  raise_alert: {
    title: z
      .string()
      .describe('The WHOLE alert in ONE line that FITS a phone notification: at most 60 characters. Lead with the outcome or the ask: past tense for outcomes ("Login redirect fixed, tests green"), imperative for asks ("Need prod DB approval to continue"). No file paths, commit hashes, tool names, or jargon. Longer titles are cut mid-word on the lock screen.'),
    body: z
      .string()
      .optional()
      .describe('EMPTY by default. If used, ONE sentence of at most 90 characters adding the one thing the title cannot hold (what changed, what the user must do, when it resets). Never a paragraph, list, or changelog; that detail belongs in the chat.'),
    severity: z
      .enum(['info', 'warning', 'critical'])
      .optional()
      .describe("'info' = FYI/status, 'warning' = needs a look soon, 'critical' = blocked or must-see-now (also pushes to the phone). Default 'info'."),
  },

} as const;

export const agentToolMeta: Record<AgentToolName, { title: string; description: string }> = {
  update_charter: {
    title: 'Update Charter',
    description:
      'Set this agent\'s charter — what it owns. Call it UNPROMPTED, once, as soon as you understand your mission (1-3 sentences: the surface you are responsible for). The human will not ask you to. Persisted on your card so future episodes (and search) know what you are.',
  },
  update_digest: {
    title: 'Update Digest',
    description:
      'Update this agent\'s rolling digest — the state of your work. The FIRST LINE must be a one-sentence outcome in plain English, <= 100 chars, past tense, what changed or what you found ("Fixed the login redirect; tests green." / "Found the leak in PaneStore; fix proposed, not applied."); the inbox shows only that line. Then owns / did / open threads, 5-10 lines. Call it UNPROMPTED whenever you complete a task or a turn\'s goal, and before you go quiet; a cold rebirth injects it as your opening context. Self-written beats a summarizer bot.',
  },
  register_wiki: {
    title: 'Register Wiki',
    description:
      'Tell your controller where your wiki lives. Call it ONCE, unprompted, as soon as you are maintaining a wiki — normally {path: "wiki"} at your project root. The path must be relative and inside your project root. Registering makes your wiki browsable/searchable from the app; re-registering just refreshes the timestamp.',
  },
  raise_alert: {
    title: 'Raise Alert',
    description:
      'Surface a ONE-LINE alert over your chat pane in sageControl (sageAlert) and, for critical, on the phone lock screen. It is a glance, not a document: a high-level title of at most 60 characters that reads like a text message from a colleague, optionally one 90-character sentence of body. Fit test: if it needs a second glance to understand, shorten it. Use it when you finish meaningful work, become blocked on the human, or find something they must see; it stays on screen until dismissed, so one alert per real state change, never spam. For a plain phone ping without a pane overlay, use `notify` instead.',
  },

};
