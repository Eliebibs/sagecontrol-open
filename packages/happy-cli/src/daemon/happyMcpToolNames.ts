import { HAPPY_BROWSER_TOOL_NAMES, type HappyBrowserToolName } from '@/daemon/browser/mcpToolDefs';

const HAPPY_BROWSER_TOOL_NAME_SET: ReadonlySet<string> = new Set(HAPPY_BROWSER_TOOL_NAMES);

export function qualifyHappyMcpToolName(toolName: string): string {
    return `mcp__happy__${toolName}`;
}

export function happyBrowserMcpToolNames(): string[] {
    return HAPPY_BROWSER_TOOL_NAMES.map(qualifyHappyMcpToolName);
}

function normalizeHappyToolName(toolName: string): string {
    if (toolName.startsWith('mcp__happy__')) {
        return toolName.slice('mcp__happy__'.length);
    }
    if (toolName.startsWith('happy__')) {
        return toolName.slice('happy__'.length);
    }
    return toolName;
}

export function isHappyBrowserToolName(toolName: string): boolean {
    return HAPPY_BROWSER_TOOL_NAME_SET.has(normalizeHappyToolName(toolName));
}

export function isHappyBrowserToolReference(toolName: string, toolCallId: string): boolean {
    if (isHappyBrowserToolName(toolName)) {
        return true;
    }

    const toolCallIdSegments = toolCallId.split(':');
    return HAPPY_BROWSER_TOOL_NAMES.some((name: HappyBrowserToolName) => (
        toolCallIdSegments.some((segment) => segment === name || segment.startsWith(`${name}-`))
    ));
}
