export const DETAIL_MAX_LINES = 12;
export const DETAIL_COLUMNS = 72;

export type DecisionKind = 'permission' | 'question';
export type DecisionAction = 'allow' | 'allowAlways' | 'deny' | 'answer';

export interface DecisionKeyInput {
    key: string;
    metaKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    shiftKey: boolean;
    repeat?: boolean;
    kind: DecisionKind;
    hasAllowAlways: boolean;
    questionAnswered: boolean;
    focusTarget: 'card' | 'composer' | 'body' | 'other';
    composerEmpty: boolean;
    defaultPrevented?: boolean;
    visibleMs?: number;
    detailCollapsedBeyondLimit: boolean;
    busy: boolean;
}

export function detailLineCount(raw: string, columns: number = DETAIL_COLUMNS): number {
    if (!raw) return 0;
    let total = 0;
    for (const line of raw.split('\n')) {
        total += Math.max(1, Math.ceil(line.length / Math.max(1, columns)));
    }
    return total;
}

export function detailExceedsLimit(raw: string): boolean {
    return detailLineCount(raw) > DETAIL_MAX_LINES;
}

export function keyboardApprovalLocked(raw: string, expanded: boolean): boolean {
    return detailExceedsLimit(raw) && !expanded;
}

export const APPROVAL_SETTLE_MS = 400;

export function decisionKeyAction(input: DecisionKeyInput): DecisionAction | null {
    if (input.busy || input.repeat || input.defaultPrevented) return null;
    if (input.focusTarget === 'other') return null;
    if (input.focusTarget === 'composer' && !input.composerEmpty) return null;
    if (input.altKey || input.ctrlKey || input.shiftKey) return null;

    if (input.key === 'Escape') {
        return input.kind === 'permission' ? 'deny' : null;
    }
    if (input.key !== 'Enter') return null;
    if (input.visibleMs !== undefined && input.visibleMs < APPROVAL_SETTLE_MS) return null;

    if (input.kind === 'question') {
        if (input.metaKey) return null;
        return input.questionAnswered ? 'answer' : null;
    }
    if (input.detailCollapsedBeyondLimit) return null;
    if (input.metaKey) return input.hasAllowAlways ? 'allowAlways' : null;
    return 'allow';
}

export type PermissionVariant = 'allow' | 'allowAlways' | 'allowAllEdits' | 'allowEverything' | 'deny';

const EDIT_TOOLS = new Set(['Edit', 'MultiEdit', 'Write', 'NotebookEdit']);
const PLAN_TOOLS = new Set(['exit_plan_mode', 'ExitPlanMode']);

export function isEditTool(tool: string): boolean {
    return EDIT_TOOLS.has(tool);
}

export function isPlanTool(tool: string): boolean {
    return PLAN_TOOLS.has(tool);
}

export function permissionVariants(tool: string, codex: boolean): PermissionVariant[] {
    if (codex) return ['allow', 'allowAlways', 'deny'];
    if (isPlanTool(tool)) return ['allow', 'allowAllEdits', 'allowEverything', 'deny'];
    if (isEditTool(tool)) return ['allow', 'allowAllEdits', 'deny'];
    return ['allow', 'allowAlways', 'deny'];
}

export function allowAlwaysVariant(tool: string, codex: boolean): PermissionVariant | null {
    const variants = permissionVariants(tool, codex);
    if (variants.includes('allowAlways')) return 'allowAlways';
    if (variants.includes('allowAllEdits')) return 'allowAllEdits';
    return null;
}
