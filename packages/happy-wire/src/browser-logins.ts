import * as z from 'zod';

export const BROWSER_LOGINS_RPC_METHOD = 'browser-logins';
export const BrowserLoginBrowserSchema = z.enum(['chrome', 'brave', 'edge', 'chromium', 'arc', 'vivaldi', 'firefox']);
export type BrowserLoginBrowser = z.infer<typeof BrowserLoginBrowserSchema>;

export const BrowserLoginProfileSchema = z.object({
    browser: BrowserLoginBrowserSchema,
    browserLabel: z.string(),
    profileId: z.string(),
    profileLabel: z.string(),
});
export type BrowserLoginProfile = z.infer<typeof BrowserLoginProfileSchema>;

export const BrowserLoginSummarySchema = z.object({
    importable: z.number().int().nonnegative(),
    skipped: z.number().int().nonnegative(),
    total: z.number().int().nonnegative().optional(),
});
export type BrowserLoginSummary = z.infer<typeof BrowserLoginSummarySchema>;

export const BrowserLoginJobSchema = z.object({
    id: z.string(),
    kind: z.enum(['preview', 'apply']),
    status: z.enum(['running', 'complete', 'error']),
    browser: BrowserLoginBrowserSchema,
    profileId: z.string(),
    summary: BrowserLoginSummarySchema.optional(),
    error: z.string().optional(),
});
export type BrowserLoginJob = z.infer<typeof BrowserLoginJobSchema>;

const profileSelection = { browser: BrowserLoginBrowserSchema, profileId: z.string().min(1).max(512) };
export const BrowserLoginsParamsSchema = z.discriminatedUnion('op', [
    z.object({ op: z.literal('list') }),
    z.object({ op: z.literal('preview'), ...profileSelection }),
    z.object({ op: z.literal('status'), requestId: z.string().min(1).max(128) }),
    z.object({ op: z.literal('apply'), previewId: z.string().min(1).max(128), ...profileSelection, confirm: z.literal(true) }),
]);
export type BrowserLoginsParams = z.infer<typeof BrowserLoginsParamsSchema>;

export const BrowserLoginsResultSchema = z.object({
    ok: z.boolean(),
    profiles: z.array(BrowserLoginProfileSchema).optional(),
    job: BrowserLoginJobSchema.optional(),
    error: z.string().optional(),
});
export type BrowserLoginsResult = z.infer<typeof BrowserLoginsResultSchema>;
