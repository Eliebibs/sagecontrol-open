const READ_ONLY = new Set(['Read', 'Glob', 'Grep', 'LS', 'WebFetch', 'WebSearch']);

const EXECUTION = new Set([
    'Bash', 'CodexBash', 'GeminiBash', 'shell', 'execute',
    'Write', 'Edit', 'MultiEdit', 'NotebookEdit', 'ExitPlanMode', 'exit_plan_mode',
]);

export const SWIPE_MAX_DETAIL_CHARS = 200;
export const SWIPE_MAX_DETAIL_LINES = 3;

export function isReadOnlyTool(tool: string | null | undefined): boolean {
    return !!tool && READ_ONLY.has(tool);
}

export function isExecutionTool(tool: string | null | undefined): boolean {
    return !!tool && EXECUTION.has(tool);
}

export function detailFitsOnCard(detail: string): boolean {
    return detail.length <= SWIPE_MAX_DETAIL_CHARS && detail.split('\n').length <= SWIPE_MAX_DETAIL_LINES;
}

export function canSwipeAllow(tool: string | null | undefined, detail: string): boolean {
    if (!isReadOnlyTool(tool)) return false;
    const d = detail.trim();
    return d.length > 0 && detailFitsOnCard(d);
}
