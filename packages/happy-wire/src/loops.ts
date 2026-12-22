import * as z from 'zod';

export const LoopScheduleSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('interval'), seconds: z.number().int().positive() }),
  z.object({ kind: z.literal('once'), at: z.string() }),
  z.object({ kind: z.literal('cron'), expr: z.string() }),
]);
export type LoopSchedule = z.infer<typeof LoopScheduleSchema>;

export const LoopStateSchema = z.enum(['armed', 'paused', 'exhausted', 'cancelled']);
export type LoopState = z.infer<typeof LoopStateSchema>;

export const LoopCreatedBySchema = z.enum(['agent', 'user', 'voice']);
export type LoopCreatedBy = z.infer<typeof LoopCreatedBySchema>;

export const LoopFireLogEntrySchema = z.object({
  at: z.string(),
  ok: z.boolean(),
  missed: z.boolean().optional(),
  error: z.string().optional(),
});
export type LoopFireLogEntry = z.infer<typeof LoopFireLogEntrySchema>;

export const LoopSchema = z.object({
  id: z.string(),
  name: z.string(),
  sessionId: z.string(),
  machineId: z.string(),
  prompt: z.string(),
  schedule: LoopScheduleSchema,
  state: LoopStateSchema,
  nextFireAt: z.string().nullable(),
  lastFiredAt: z.string().nullable(),
  fireCount: z.number(),
  maxFires: z.number(),
  createdBy: LoopCreatedBySchema,
  createdAt: z.string(),
  fireLog: z.array(LoopFireLogEntrySchema).optional(),
});
export type Loop = z.infer<typeof LoopSchema>;

export const LOOP_MAX_FIRES_CAP = 500;

export const LOOP_FIRE_LOG_SIZE = 20;
