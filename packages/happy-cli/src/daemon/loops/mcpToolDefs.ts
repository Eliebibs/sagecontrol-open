import { z } from 'zod';
import { LoopScheduleSchema, LOOP_MAX_FIRES_CAP } from '@slopus/happy-wire';

export const LOOP_TOOL_NAMES = [
  'loop_create',
  'loop_update',
  'loop_pause',
  'loop_resume',
  'loop_cancel',
  'loop_list',
] as const;

export type LoopToolName = (typeof LOOP_TOOL_NAMES)[number];

export const loopToolInputSchemas = {
  loop_create: {
    name: z.string().describe('Short human label for the loop, e.g. "watch CI"'),
    prompt: z
      .string()
      .describe('Prompt injected verbatim at each fire. MUST be self-contained — a fire may land in a fresh context.'),
    schedule: LoopScheduleSchema.describe(
      'One of: {kind:"interval",seconds:N} | {kind:"once",at:ISO} | {kind:"cron",expr:"5-field"}',
    ),
    maxFires: z
      .number()
      .int()
      .min(1)
      .max(LOOP_MAX_FIRES_CAP)
      .describe(`REQUIRED hard cap on total fires (1..${LOOP_MAX_FIRES_CAP}). Set it deliberately.`),
  },
  loop_update: {
    id: z.string().describe('Loop id to update'),
    prompt: z.string().optional(),
    schedule: LoopScheduleSchema.optional(),
    maxFires: z.number().int().min(1).max(LOOP_MAX_FIRES_CAP).optional(),
  },
  loop_pause: { id: z.string().describe('Loop id to pause') },
  loop_resume: { id: z.string().describe('Loop id to resume') },
  loop_cancel: { id: z.string().describe('Loop id to cancel (permanent)') },
  loop_list: {},
} as const;

export const loopToolMeta: Record<LoopToolName, { title: string; description: string }> = {
  loop_create: {
    title: 'Create Loop',
    description:
      'Create a managed loop that re-prompts THIS session on a schedule. Use instead of ScheduleWakeup/cron/sleep. Prompt must be self-contained; always name and cap it (maxFires required).',
  },
  loop_update: {
    title: 'Update Loop',
    description: 'Update a loop\'s prompt, schedule, or maxFires by id.',
  },
  loop_pause: { title: 'Pause Loop', description: 'Pause a loop (stops firing; resumable).' },
  loop_resume: { title: 'Resume Loop', description: 'Resume a paused loop.' },
  loop_cancel: { title: 'Cancel Loop', description: 'Cancel a loop permanently.' },
  loop_list: { title: 'List Loops', description: 'List all loops for the calling session.' },
};
