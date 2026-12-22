import { describe, expect, it } from 'vitest';
import {
    allowAlwaysVariant,
    decisionKeyAction,
    detailExceedsLimit,
    detailLineCount,
    keyboardApprovalLocked,
    permissionVariants,
    type DecisionKeyInput,
} from './decisionPolicy';

const base: DecisionKeyInput = {
    key: 'Enter', metaKey: false, ctrlKey: false, altKey: false, shiftKey: false,
    kind: 'permission', hasAllowAlways: true, questionAnswered: false,
    focusTarget: 'body', composerEmpty: true, detailCollapsedBeyondLimit: false, busy: false, visibleMs: 1000,
};
const press = (over: Partial<DecisionKeyInput>) => decisionKeyAction({ ...base, ...over });

describe('decisionKeyAction', () => {
    it('fails closed when focus is on another interactive element', () => {
        expect(press({ focusTarget: 'other', composerEmpty: false })).toBeNull();
        expect(press({ focusTarget: 'other', composerEmpty: false, key: 'Escape' })).toBeNull();
    });
    it('decides when focus is inside the card itself', () => {
        expect(press({ focusTarget: 'card' })).toBe('allow');
    });
    it('ignores events another handler consumed', () => {
        expect(press({ defaultPrevented: true })).toBeNull();
    });
    it('needs the card on screen for a moment before approving, but denies at once', () => {
        expect(press({ visibleMs: 50 })).toBeNull();
        expect(press({ visibleMs: 50, key: 'Escape' })).toBe('deny');
    });

    it('Enter allows, Cmd+Enter allows always, Escape denies', () => {
        expect(press({})).toBe('allow');
        expect(press({ metaKey: true })).toBe('allowAlways');
        expect(press({ key: 'Escape' })).toBe('deny');
    });

    it('Cmd+Enter does nothing when no allow-always variant exists', () => {
        expect(press({ metaKey: true, hasAllowAlways: false })).toBeNull();
    });

    it('leaves every key to a focused, non-empty composer', () => {
        const typing = { focusTarget: 'composer' as const, composerEmpty: false };
        expect(press(typing)).toBeNull();
        expect(press({ ...typing, key: 'Escape' })).toBeNull();
        expect(press({ ...typing, metaKey: true })).toBeNull();
    });

    it('still decides when the composer is focused but empty', () => {
        expect(press({ focusTarget: 'composer', composerEmpty: true })).toBe('allow');
    });

    it('decides when the composer is not focused even if it has text', () => {
        expect(press({ focusTarget: 'body', composerEmpty: false })).toBe('allow');
    });

    it('disables keyboard approval while a long request is collapsed, but never Escape', () => {
        const locked = { detailCollapsedBeyondLimit: true };
        expect(press(locked)).toBeNull();
        expect(press({ ...locked, metaKey: true })).toBeNull();
        expect(press({ ...locked, key: 'Escape' })).toBe('deny');
    });

    it('ignores modifiers other than Cmd, auto-repeat and in-flight decisions', () => {
        expect(press({ shiftKey: true })).toBeNull();
        expect(press({ altKey: true })).toBeNull();
        expect(press({ ctrlKey: true })).toBeNull();
        expect(press({ repeat: true })).toBeNull();
        expect(press({ busy: true })).toBeNull();
    });

    it('questions answer on Enter only when answered, and Escape never answers', () => {
        expect(press({ kind: 'question' })).toBeNull();
        expect(press({ kind: 'question', questionAnswered: true })).toBe('answer');
        expect(press({ kind: 'question', questionAnswered: true, metaKey: true })).toBeNull();
        expect(press({ kind: 'question', key: 'Escape' })).toBeNull();
    });

    it('ignores unrelated keys', () => {
        expect(press({ key: 'a' })).toBeNull();
    });
});

describe('request length lock', () => {
    it('counts wrapped lines', () => {
        expect(detailLineCount('')).toBe(0);
        expect(detailLineCount('ls')).toBe(1);
        expect(detailLineCount('a\nb\nc')).toBe(3);
        expect(detailLineCount('x'.repeat(145), 72)).toBe(3);
    });

    it('locks only long, collapsed requests', () => {
        const long = Array.from({ length: 14 }, (_, i) => `line ${i}`).join('\n');
        expect(detailExceedsLimit(long)).toBe(true);
        expect(keyboardApprovalLocked(long, false)).toBe(true);
        expect(keyboardApprovalLocked(long, true)).toBe(false);
        expect(keyboardApprovalLocked('rm -rf dist', false)).toBe(false);
    });

    it('a 12-line request is fully visible and not locked', () => {
        const twelve = Array.from({ length: 12 }, (_, i) => `l${i}`).join('\n');
        expect(keyboardApprovalLocked(twelve, false)).toBe(false);
    });
});

describe('permissionVariants', () => {
    it('mirrors the PermissionFooter ladders', () => {
        expect(permissionVariants('Bash', false)).toEqual(['allow', 'allowAlways', 'deny']);
        expect(permissionVariants('Edit', false)).toEqual(['allow', 'allowAllEdits', 'deny']);
        expect(permissionVariants('ExitPlanMode', false)).toEqual(['allow', 'allowAllEdits', 'allowEverything', 'deny']);
        expect(permissionVariants('CodexBash', true)).toEqual(['allow', 'allowAlways', 'deny']);
    });

    it('maps Cmd+Enter to the right variant', () => {
        expect(allowAlwaysVariant('Bash', false)).toBe('allowAlways');
        expect(allowAlwaysVariant('Write', false)).toBe('allowAllEdits');
    });
});
