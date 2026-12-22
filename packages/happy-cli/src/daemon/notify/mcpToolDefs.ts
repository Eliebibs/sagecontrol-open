import { z } from 'zod';

export const NOTIFY_TOOL_NAMES = ['notify'] as const;

export type NotifyToolName = (typeof NOTIFY_TOOL_NAMES)[number];

export const notifyToolInputSchemas = {
  notify: {
    title: z
      .string()
      .min(1)
      .max(200)
      .describe('Short push title — what happened. e.g. "Build finished" or "Blocked: need a decision".'),
    body: z
      .string()
      .min(1)
      .max(500)
      .describe('One line the user can act on straight from the lock screen.'),
  },
} as const;

export const notifyToolMeta: Record<NotifyToolName, { title: string; description: string }> = {
  notify: {
    title: 'Notify User',
    description:
      "Push a notification to the user's phone NOW, on every device. Use ONLY when something needs their attention and they may not be looking: long work just finished, or you are blocked on something urgent only they can unblock. It buzzes a real human: deliberate and sparing, never for routine progress. Title: at most 60 characters, high level, outcome or ask first ('Login redirect fixed, tests green', 'Need prod DB approval to continue'), no paths, hashes, or tool names. Body: optional, one sentence of at most 90 characters with the one detail the title cannot hold. A title that needs a second glance to understand is too long.",
  },
};
