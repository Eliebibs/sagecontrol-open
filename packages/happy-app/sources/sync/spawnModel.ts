import { resolveAgentDefaultConfig, type AgentDefaultOverrides } from './agentDefaults';

export function resolveSpawnModelMode(
    requested: string | undefined,
    agent: string | null | undefined,
    overrides: AgentDefaultOverrides | null | undefined,
): string | undefined {
    const model = requested ?? resolveAgentDefaultConfig(overrides, agent).modelMode;
    return model && model !== 'default' ? model : undefined;
}
