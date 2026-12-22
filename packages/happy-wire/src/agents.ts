import * as z from 'zod';
import { AgentWikiFacetSchema } from './wiki';

export const AgentProviderSchema = z.enum(['claude', 'codex', 'kimi']);
export type AgentProvider = z.infer<typeof AgentProviderSchema>;

export const AgentStateSchema = z.enum(['active', 'dormant', 'archived']);
export type AgentState = z.infer<typeof AgentStateSchema>;

export const AgentBirthSchema = z.enum(['new', 'resume', 'rebirth']);
export type AgentBirth = z.infer<typeof AgentBirthSchema>;

export const AgentTextSourceSchema = z.enum(['agent', 'auto']);
export type AgentTextSource = z.infer<typeof AgentTextSourceSchema>;

export const AgentAlertSeveritySchema = z.enum(['info', 'warning', 'critical']);
export type AgentAlertSeverity = z.infer<typeof AgentAlertSeveritySchema>;

export const AgentAlertSchema = z.object({
  id: z.string(),
  sessionId: z.string(),
  title: z.string(),
  body: z.string(),
  severity: AgentAlertSeveritySchema,
  createdAt: z.string(),
});
export type AgentAlert = z.infer<typeof AgentAlertSchema>;

export const AGENT_ALERTS_CAP = 5;
export const AGENT_ALERT_TITLE_MAX_CHARS = 120;
export const AGENT_ALERT_BODY_MAX_CHARS = 200;

export const AgentLineageEntrySchema = z.object({
  sessionId: z.string(),
  provider: z.string(),
  startedAt: z.string(),
  endedAt: z.string().nullable(),
  birth: AgentBirthSchema,
});
export type AgentLineageEntry = z.infer<typeof AgentLineageEntrySchema>;

export const AgentImmortalFacetSchema = z.object({
  enabledAt: z.number(),
  status: z.enum(['pending', 'ready']),
  reviveAttempts: z.number().default(0),
  gaveUpAt: z.number().nullish(),
  lastError: z.string().nullish(),
});
export type AgentImmortalFacet = z.infer<typeof AgentImmortalFacetSchema>;

export const AgentBackgroundFacetSchema = z.object({
  backgroundedAt: z.number(),
  homeTabId: z.string().nullish(),
  homeTabName: z.string().nullish(),
});
export type AgentBackgroundFacet = z.infer<typeof AgentBackgroundFacetSchema>;

export const AgentWorkspaceFacetSchema = z.object({
  path: z.string(),
  name: z.string(),
});
export type AgentWorkspaceFacet = z.infer<typeof AgentWorkspaceFacetSchema>;

export const AgentCardSchema = z.object({
  id: z.string(),
  name: z.string(),
  charter: z.string(),
  digest: z.string(),
  charterSource: AgentTextSourceSchema.optional(),
  digestSource: AgentTextSourceSchema.optional(),
  nameSource: AgentTextSourceSchema.optional(),
  tagsSource: AgentTextSourceSchema.optional(),
  autoUpdatedAt: z.string().optional(),
  alerts: z.array(AgentAlertSchema).optional(),
  machineId: z.string(),
  projectPath: z.string(),
  provider: AgentProviderSchema,
  modelMode: z.string().optional(),
  lineage: z.array(AgentLineageEntrySchema),
  filesTouched: z.array(z.string()),
  lastActiveAt: z.string(),
  state: AgentStateSchema,
  tags: z.array(z.string()),
  wiki: AgentWikiFacetSchema.optional(),
  immortal: AgentImmortalFacetSchema.optional(),
  background: AgentBackgroundFacetSchema.optional(),
  workspace: AgentWorkspaceFacetSchema.optional(),
});
export type AgentCard = z.infer<typeof AgentCardSchema>;

export const AGENT_FILES_TOUCHED_CAP = 100;

export const AGENT_TEXT_MAX_BYTES = 8192;

export const AgentReviveResultSchema = z.object({
  ok: z.boolean(),
  sessionId: z.string().optional(),
  birth: z.enum(['resume', 'rebirth']).optional(),
  error: z.string().optional(),
});
export type AgentReviveResult = z.infer<typeof AgentReviveResultSchema>;

export const AgentArchiveResultSchema = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
});
export type AgentArchiveResult = z.infer<typeof AgentArchiveResultSchema>;
