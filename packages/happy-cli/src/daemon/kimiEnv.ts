export function kimiEnvOverlay(
    ambient: NodeJS.ProcessEnv = process.env,
): { env: Record<string, string> } | { errorMessage: string } {
    const key = ambient.MOONSHOT_API_KEY;
    if (!key) {
        return {
            errorMessage:
                'Cannot spawn a kimi session: MOONSHOT_API_KEY is not set in the daemon environment.',
        };
    }
    const model = ambient.KIMI_MODEL || 'kimi-k2.5';
    return {
        env: {
            ANTHROPIC_BASE_URL: 'https://api.moonshot.ai/anthropic',
            ANTHROPIC_AUTH_TOKEN: key,
            ANTHROPIC_MODEL: model,
            ANTHROPIC_DEFAULT_OPUS_MODEL: model,
            ANTHROPIC_DEFAULT_SONNET_MODEL: model,
            ANTHROPIC_DEFAULT_HAIKU_MODEL: model,
            CLAUDE_CODE_SUBAGENT_MODEL: model,
            HAPPY_FLAVOR: 'kimi',
        },
    };
}
