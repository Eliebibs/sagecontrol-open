import { describe, expect, it } from 'vitest';
import { resolveAgentInputPrimaryAction, shouldOfferStopBesideSend } from './agentInputPrimaryAction';

describe('resolveAgentInputPrimaryAction', () => {
    const base = {
        hasComposerContent: false,
        isSendBlocked: false,
        isSendDisabled: false,
        showAbortButton: false,
        canAbort: true,
    };

    it('shows Stop for a blank composer while the agent is thinking', () => {
        expect(resolveAgentInputPrimaryAction({
            ...base,
            showAbortButton: true,
        })).toBe('stop');
    });

    it('switches to Send as soon as a follow-up has content', () => {
        expect(resolveAgentInputPrimaryAction({
            ...base,
            hasComposerContent: true,
            showAbortButton: true,
        })).toBe('send');
    });

    it('does not show Stop when there is no abort handler', () => {
        expect(resolveAgentInputPrimaryAction({
            ...base,
            showAbortButton: true,
            canAbort: false,
        })).toBe('idle');
    });

    it('keeps an empty idle composer inactive', () => {
        expect(resolveAgentInputPrimaryAction(base)).toBe('idle');
    });

    it('preserves the blocked-send affordance for content', () => {
        expect(resolveAgentInputPrimaryAction({
            ...base,
            hasComposerContent: true,
            isSendBlocked: true,
            showAbortButton: true,
        })).toBe('blocked');
    });
});

describe('shouldOfferStopBesideSend', () => {
    it('keeps Stop reachable next to Send while a follow-up is queued', () => {
        expect(shouldOfferStopBesideSend({ hasComposerContent: true, showAbortButton: true, canAbort: true })).toBe(true);
    });
    it('does not duplicate Stop when the field is empty (Stop is the primary then)', () => {
        expect(shouldOfferStopBesideSend({ hasComposerContent: false, showAbortButton: true, canAbort: true })).toBe(false);
    });
    it('offers nothing when the agent cannot be aborted or is idle', () => {
        expect(shouldOfferStopBesideSend({ hasComposerContent: true, showAbortButton: true, canAbort: false })).toBe(false);
        expect(shouldOfferStopBesideSend({ hasComposerContent: true, showAbortButton: false, canAbort: true })).toBe(false);
    });
});
