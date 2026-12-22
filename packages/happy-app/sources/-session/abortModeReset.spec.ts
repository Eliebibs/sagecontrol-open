import { describe, expect, it } from 'vitest';
import { agentModesToClearOnAbort } from './abortModeReset';
import { getAvailableModels, resolveCurrentOption } from '@/components/modelModeOptions';
import { getCodeAgentDefaults } from '@/sync/agentDefaults';

const translate = (key: string) => `tr:${key}`;

function pickerModelKey(opts: {
    modelMode?: string | null;
    currentModelCode?: string | null;
}): string | null {
    const models = getAvailableModels('codex', null, translate);
    return resolveCurrentOption(models, [
        opts.modelMode,
        opts.currentModelCode,
        getCodeAgentDefaults('codex').modelMode,
    ])?.key ?? null;
}

describe('Stop must not forget the chosen model', () => {
    it('clears only permissionMode', () => {
        expect(agentModesToClearOnAbort()).toEqual({ permissionMode: null });
    });

    it('does not clear modelMode or effortLevel', () => {
        const patch = agentModesToClearOnAbort();
        expect('modelMode' in patch).toBe(false);
        expect('effortLevel' in patch).toBe(false);
    });

    it('keeps a Codex session on gpt-6-astra across a Stop', () => {
        expect(pickerModelKey({ modelMode: 'gpt-6-astra' })).toBe('gpt-6-astra');

        const patch = agentModesToClearOnAbort();
        const modelModeAfterStop = 'modelMode' in patch ? patch.modelMode : 'gpt-6-astra';
        expect(pickerModelKey({ modelMode: modelModeAfterStop })).toBe('gpt-6-astra');
    });

    it('regression: clearing modelMode on Stop silently reverted to gpt-5.6-sol', () => {
        expect(pickerModelKey({ modelMode: null })).toBe('gpt-5.6-sol');
        expect(getCodeAgentDefaults('codex').modelMode).toBe('gpt-5.6-sol');
    });

    it('the label follows the model the CLI reports, not the agent default', () => {
        expect(pickerModelKey({ modelMode: null, currentModelCode: 'gpt-6-astra' })).toBe('gpt-6-astra');
        expect(pickerModelKey({ modelMode: 'gpt-5.6-sol', currentModelCode: 'gpt-6-astra' })).toBe('gpt-5.6-sol');
    });
});
