import * as z from 'zod';

export const AgentWikiFacetSchema = z.object({
  path: z.string(),
  registeredAt: z.number(),
  updatedAt: z.number(),
});
export type AgentWikiFacet = z.infer<typeof AgentWikiFacetSchema>;

export const WIKI_PATH_MAX_BYTES = 256;

export const WIKI_READ_MAX_BYTES = 256 * 1024;

export const WIKI_LIST_MAX_FILES = 500;

export const WIKI_SEARCH_MAX_HITS = 200;

export const WIKI_QUERY_MIN_CHARS = 2;
export const WIKI_QUERY_MAX_CHARS = 128;

export const WIKI_HIT_TEXT_MAX_CHARS = 300;

export const WIKI_ALLOWED_EXTENSIONS = ['.md', '.txt'] as const;

export const WikiListParamsSchema = z.object({ sessionId: z.string() });
export type WikiListParams = z.infer<typeof WikiListParamsSchema>;

export const WikiFileEntrySchema = z.object({
  path: z.string(),
  size: z.number(),
  mtime: z.number(),
});
export type WikiFileEntry = z.infer<typeof WikiFileEntrySchema>;

export const WikiListResultSchema = z.object({
  ok: z.boolean(),
  files: z.array(WikiFileEntrySchema).optional(),
  truncated: z.boolean().optional(),
  error: z.string().optional(),
});
export type WikiListResult = z.infer<typeof WikiListResultSchema>;

export const WikiReadParamsSchema = z.object({
  sessionId: z.string(),
  path: z.string(),
});
export type WikiReadParams = z.infer<typeof WikiReadParamsSchema>;

export const WikiReadResultSchema = z.object({
  ok: z.boolean(),
  content: z.string().optional(),
  truncated: z.boolean().optional(),
  size: z.number().optional(),
  error: z.string().optional(),
});
export type WikiReadResult = z.infer<typeof WikiReadResultSchema>;

export const WikiSearchParamsSchema = z.object({
  sessionId: z.string(),
  query: z.string(),
});
export type WikiSearchParams = z.infer<typeof WikiSearchParamsSchema>;

export const WikiSearchHitSchema = z.object({
  path: z.string(),
  line: z.number(),
  text: z.string(),
});
export type WikiSearchHit = z.infer<typeof WikiSearchHitSchema>;

export const WikiSearchResultSchema = z.object({
  ok: z.boolean(),
  hits: z.array(WikiSearchHitSchema).optional(),
  truncated: z.boolean().optional(),
  error: z.string().optional(),
});
export type WikiSearchResult = z.infer<typeof WikiSearchResultSchema>;
