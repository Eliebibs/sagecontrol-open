import * as z from 'zod';

export const BROWSER_ACTION_SNAPSHOT_MAX_BYTES = 24 * 1024;

export const BROWSER_SNAPSHOT_MAX_BYTES = 128 * 1024;

export const BROWSER_EVALUATE_MAX_BYTES = 16 * 1024;

export const BROWSER_URL_MAX_CHARS = 2048;

export const BROWSER_TYPE_MAX_CHARS = 8192;

export const BROWSER_PASTE_IMAGE_MAX_BYTES = 8 * 1024 * 1024;
export const BROWSER_PASTE_BASE64_MAX_CHARS = Math.ceil(BROWSER_PASTE_IMAGE_MAX_BYTES / 3) * 4;
export const BROWSER_STREAM_MAX_MESSAGE_BYTES = BROWSER_PASTE_BASE64_MAX_CHARS + 4096;
export const BrowserPasteContentSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('text'), text: z.string().min(1).max(BROWSER_TYPE_MAX_CHARS) }),
  z.object({ kind: z.literal('image'), mimeType: z.enum(['image/png', 'image/jpeg', 'image/webp', 'image/gif']),
    base64: z.string().min(4).max(BROWSER_PASTE_BASE64_MAX_CHARS) }),
]);
export type BrowserPasteContent = z.infer<typeof BrowserPasteContentSchema>;

export const BROWSER_SCREENCAST_MAX_FPS = 60;
export const BROWSER_SCREENCAST_JPEG_QUALITY = 72;
export const BROWSER_SETTLED_JPEG_QUALITY = 90;

export const BROWSER_VIEWPORT = { width: 1280, height: 800 } as const;
export const BROWSER_VIEWPORT_MIN = { width: 64, height: 64 } as const;
export const BROWSER_VIEWPORT_MAX = { width: 2560, height: 2560 } as const;
export const BROWSER_VIEWPORT_MAX_AREA = 2560 * 1600;

export function fitBrowserViewport(width: number, height: number): { width: number; height: number } {
  if (!Number.isFinite(width) || !Number.isFinite(height)) throw new Error('Browser viewport dimensions must be finite');
  const requestedWidth = Math.max(BROWSER_VIEWPORT_MIN.width, Math.round(width));
  const requestedHeight = Math.max(BROWSER_VIEWPORT_MIN.height, Math.round(height));
  const longest = Math.max(requestedWidth, requestedHeight);
  const axisScale = Math.min(1, BROWSER_VIEWPORT_MAX.width / longest);
  const axisWidth = requestedWidth * axisScale;
  const axisHeight = requestedHeight * axisScale;
  const areaScale = Math.min(1, Math.sqrt(BROWSER_VIEWPORT_MAX_AREA / (axisWidth * axisHeight)));
  return {
    width: Math.max(BROWSER_VIEWPORT_MIN.width, Math.floor(axisWidth * areaScale)),
    height: Math.max(BROWSER_VIEWPORT_MIN.height, Math.floor(axisHeight * areaScale)),
  };
}

export const BROWSER_DEVICE_SCALE = 2;

export const BROWSER_SEARCH_URLS = {
  google: 'https://www.google.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q=',
  bing: 'https://www.bing.com/search?q=',
} as const;
export type BrowserSearchEngine = keyof typeof BROWSER_SEARCH_URLS;

export const BrowserOpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('open'), url: z.string().optional() }),
  z.object({ op: z.literal('navigate'), url: z.string(), searchUrl: z.string().optional() }),
  z.object({ op: z.literal('back') }),
  z.object({ op: z.literal('forward') }),
  z.object({ op: z.literal('reload') }),
  z.object({ op: z.literal('snapshot') }),
  z.object({
    op: z.literal('click'),
    ref: z.string(),
    button: z.enum(['left', 'right', 'middle']).optional(),
    doubleClick: z.boolean().optional(),
  }),
  z.object({
    op: z.literal('type'),
    ref: z.string(),
    text: z.string(),
    submit: z.boolean().optional(),
    slowly: z.boolean().optional(),
  }),
  z.object({ op: z.literal('pressKey'), key: z.string() }),
  z.object({ op: z.literal('paste'), content: BrowserPasteContentSchema }),
  z.object({ op: z.literal('screenshot') }),
  z.object({
    op: z.literal('waitFor'),
    text: z.string().optional(),
    textGone: z.string().optional(),
    timeSeconds: z.number().optional(),
  }),
  z.object({ op: z.literal('evaluate'), fn: z.string() }),
  z.object({ op: z.literal('status') }),
  z.object({ op: z.literal('resize'), width: z.number(), height: z.number() }),
  z.object({ op: z.literal('claimViewport'), width: z.number(), height: z.number() }),
]);
export type BrowserOp = z.infer<typeof BrowserOpSchema>;

export const BrowserPageStateSchema = z.object({
  url: z.string(),
  title: z.string(),
  loading: z.boolean(),
  canGoBack: z.boolean(),
  canGoForward: z.boolean(),
  viewportWidth: z.number().optional(),
  viewportHeight: z.number().optional(),
});
export type BrowserPageState = z.infer<typeof BrowserPageStateSchema>;

export const BrowserOpResultSchema = z.object({
  ok: z.boolean(),
  state: BrowserPageStateSchema.optional(),
  snapshot: z.string().optional(),
  snapshotTruncated: z.boolean().optional(),
  screenshotBase64: z.string().optional(),
  value: z.string().optional(),
  error: z.string().optional(),
});
export type BrowserOpResult = z.infer<typeof BrowserOpResultSchema>;

export const BrowserTabStateSchema = z.object({
  tabId: z.string(),
  url: z.string(),
  title: z.string(),
  running: z.boolean(),
  summonSeq: z.number(),
  updatedAt: z.number(),
});
export type BrowserTabState = z.infer<typeof BrowserTabStateSchema>;

export const BrowserBindParamsSchema = z.object({
  bindings: z.array(z.object({ sessionId: z.string(), tabId: z.string() })),
});
export type BrowserBindParams = z.infer<typeof BrowserBindParamsSchema>;

export const BrowserBindResultSchema = z.object({
  ok: z.boolean(),
  error: z.string().optional(),
});
export type BrowserBindResult = z.infer<typeof BrowserBindResultSchema>;

export const BrowserTabOpParamsSchema = z.object({
  tabId: z.string(),
  operation: BrowserOpSchema,
});
export type BrowserTabOpParams = z.infer<typeof BrowserTabOpParamsSchema>;

export const BrowserStreamTokenParamsSchema = z.object({ tabId: z.string() });
export type BrowserStreamTokenParams = z.infer<typeof BrowserStreamTokenParamsSchema>;

export const BrowserStreamTokenResultSchema = z.object({
  ok: z.boolean(),
  port: z.number().optional(),
  token: z.string().optional(),
  hosts: z.array(z.string()).optional(),
  error: z.string().optional(),
});
export type BrowserStreamTokenResult = z.infer<typeof BrowserStreamTokenResultSchema>;

export const BROWSER_STREAM_TOKEN_TTL_MS = 60_000;

export const BrowserInputEventSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('reset') }),
  z.object({
    kind: z.literal('mouse'),
    type: z.enum(['mousePressed', 'mouseReleased', 'mouseMoved', 'mouseWheel']),
    x: z.number(),
    y: z.number(),
    button: z.enum(['none', 'left', 'right', 'middle']).optional(),
    clickCount: z.number().optional(),
    deltaX: z.number().optional(),
    deltaY: z.number().optional(),
    modifiers: z.number().optional(),
  }),
  z.object({
    kind: z.literal('key'),
    type: z.enum(['keyDown', 'keyUp', 'char']),
    key: z.string().optional(),
    code: z.string().optional(),
    text: z.string().optional(),
    modifiers: z.number().optional(),
  }),
]);
export type BrowserInputEvent = z.infer<typeof BrowserInputEventSchema>;
