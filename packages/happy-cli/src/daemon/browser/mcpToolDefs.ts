import { z } from 'zod';

export const BROWSER_TOOL_NAMES = [
    'browser_open',
    'browser_navigate',
    'browser_snapshot',
    'browser_click',
    'browser_type',
    'browser_press_key',
    'browser_screenshot',
    'browser_wait_for',
    'browser_evaluate',
    'browser_back',
] as const;

export type BrowserToolName = (typeof BROWSER_TOOL_NAMES)[number];

export const SAGE_BROWSER_TOOL_NAMES = [
    'sage_browser_open',
    'sage_browser_navigate',
    'sage_browser_snapshot',
    'sage_browser_click',
    'sage_browser_type',
    'sage_browser_press_key',
    'sage_browser_screenshot',
    'sage_browser_wait_for',
    'sage_browser_evaluate',
    'sage_browser_back',
] as const;

export type SageBrowserToolName = (typeof SAGE_BROWSER_TOOL_NAMES)[number];
export type HappyBrowserToolName = BrowserToolName | SageBrowserToolName;

export const HAPPY_BROWSER_TOOL_NAMES = [
    ...SAGE_BROWSER_TOOL_NAMES,
    ...BROWSER_TOOL_NAMES,
] as const;

export const sageBrowserAliasToBrowserToolName: Record<SageBrowserToolName, BrowserToolName> = {
    sage_browser_open: 'browser_open',
    sage_browser_navigate: 'browser_navigate',
    sage_browser_snapshot: 'browser_snapshot',
    sage_browser_click: 'browser_click',
    sage_browser_type: 'browser_type',
    sage_browser_press_key: 'browser_press_key',
    sage_browser_screenshot: 'browser_screenshot',
    sage_browser_wait_for: 'browser_wait_for',
    sage_browser_evaluate: 'browser_evaluate',
    sage_browser_back: 'browser_back',
};

export function canonicalBrowserToolName(toolName: HappyBrowserToolName): BrowserToolName {
    return toolName.startsWith('sage_browser_')
        ? sageBrowserAliasToBrowserToolName[toolName as SageBrowserToolName]
        : toolName as BrowserToolName;
}

export const canonicalBrowserToolInputSchemas = {
    browser_open: {
        url: z.string().optional().describe('Optional URL to open immediately (defaults to keeping the current page).'),
    },
    browser_navigate: {
        url: z.string().describe('URL to navigate to. Scheme optional — bare domains get https://.'),
    },
    browser_snapshot: {},
    browser_click: {
        ref: z.string().describe('Element ref from the latest snapshot, e.g. "e12".'),
        button: z.enum(['left', 'right', 'middle']).optional().describe('Mouse button, default left.'),
        doubleClick: z.boolean().optional().describe('Double-click instead of single.'),
    },
    browser_type: {
        ref: z.string().describe('Element ref of the input/textarea from the latest snapshot.'),
        text: z.string().describe('Text to enter. Replaces the field content unless slowly=true.'),
        submit: z.boolean().optional().describe('Press Enter after typing.'),
        slowly: z.boolean().optional().describe('Type character-by-character (for pages with per-key handlers).'),
    },
    browser_press_key: {
        key: z.string().describe('Key name (Playwright syntax): "Enter", "Escape", "ArrowDown", "Control+a", …'),
    },
    browser_screenshot: {},
    browser_wait_for: {
        text: z.string().optional().describe('Wait until this text is visible.'),
        textGone: z.string().optional().describe('Wait until this text disappears.'),
        timeSeconds: z.number().optional().describe('Plain wait, capped at 30s.'),
    },
    browser_evaluate: {
        fn: z.string().describe('A JavaScript function expression, e.g. "() => document.title". Its return value comes back JSON-serialized.'),
    },
    browser_back: {},
} as const;

export const canonicalBrowserToolMeta: Record<BrowserToolName, { title: string; description: string }> = {
    browser_open: {
        title: 'Open Browser',
        description:
            'Open (or ensure) this workspace tab\'s browser and summon its pane so the human can watch. Each tab has ONE browser, shared between you and the human — you both see and drive the same page. Call this first; then navigate.',
    },
    browser_navigate: {
        title: 'Browser Navigate',
        description:
            'Navigate the tab\'s browser to a URL. Returns page state plus an aria snapshot with [ref=eN] element refs for follow-up clicks.',
    },
    browser_snapshot: {
        title: 'Browser Snapshot',
        description:
            'Read the current page as an accessibility (aria) tree with [ref=eN] element refs — the primary, token-efficient way to read pages. Prefer this over screenshots for reading; refs from it drive browser_click / browser_type.',
    },
    browser_click: {
        title: 'Browser Click',
        description:
            'Click an element by its [ref=eN] from the latest snapshot. Returns fresh page state + snapshot after the click settles.',
    },
    browser_type: {
        title: 'Browser Type',
        description:
            'Type text into an input identified by its snapshot ref. Set submit=true to press Enter after. Returns fresh state + snapshot.',
    },
    browser_press_key: {
        title: 'Browser Press Key',
        description:
            'Press a keyboard key (Playwright key syntax, combos like "Control+a" allowed) on the page.',
    },
    browser_screenshot: {
        title: 'Browser Screenshot',
        description:
            'Capture a JPEG screenshot of the current page, returned as an image. Use for VISUAL verification (layout, images, charts); use browser_snapshot for reading content.',
    },
    browser_wait_for: {
        title: 'Browser Wait For',
        description:
            'Wait for text to appear/disappear, or a fixed number of seconds — for pages that load content asynchronously.',
    },
    browser_evaluate: {
        title: 'Browser Evaluate',
        description:
            'Run a JavaScript function expression in the page and get its JSON-serialized return value. Escape hatch for what snapshot/click cannot express.',
    },
    browser_back: {
        title: 'Browser Back',
        description: 'Go back one entry in the tab browser\'s history.',
    },
};

export const browserToolInputSchemas: Record<HappyBrowserToolName, (typeof canonicalBrowserToolInputSchemas)[BrowserToolName]> = Object.fromEntries(
    HAPPY_BROWSER_TOOL_NAMES.map((name) => [name, canonicalBrowserToolInputSchemas[canonicalBrowserToolName(name)]])
) as Record<HappyBrowserToolName, (typeof canonicalBrowserToolInputSchemas)[BrowserToolName]>;

export const browserToolMeta: Record<HappyBrowserToolName, { title: string; description: string }> = Object.fromEntries(
    HAPPY_BROWSER_TOOL_NAMES.map((name) => {
        const canonicalName = canonicalBrowserToolName(name);
        const meta = canonicalBrowserToolMeta[canonicalName];
        if (!name.startsWith('sage_browser_')) return [name, meta];
        return [name, {
            ...meta,
            title: `Sage ${meta.title}`,
            description: `${meta.description} This sage_browser_* alias is the preferred Happy tool name when generic Playwright browser tools are also installed; it still drives the same tab-scoped sageBrowser pane.`,
        }];
    })
) as Record<HappyBrowserToolName, { title: string; description: string }>;
