const DEFAULT_AGENT_LB_URL = 'http://127.0.0.1:2455';
export const SUBSCRIPTION_PROXY_TOKEN = 'sagecontrol-subscription-only';

const BLOCKED_ENV = [
    'ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN',
    'CLAUDE_CODE_OAUTH_REFRESH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN_FILE_DESCRIPTOR',
    'CLAUDE_CODE_API_KEY_FILE_DESCRIPTOR', 'CLAUDE_CODE_GATEWAY_TOKEN',
    'CLAUDE_CODE_GATEWAY_TOKEN_FILE_DESCRIPTOR', 'ANTHROPIC_CUSTOM_HEADERS',
    'ANTHROPIC_UNIX_SOCKET', 'ANTHROPIC_API_HOST',
    'ANTHROPIC_BEDROCK_BASE_URL', 'ANTHROPIC_VERTEX_BASE_URL',
    'ANTHROPIC_BEDROCK_MANTLE_BASE_URL', 'ANTHROPIC_AWS_BASE_URL', 'ANTHROPIC_AWS_API_KEY',
    'ANTHROPIC_GOOGLE_CLOUD_BASE_URL', 'ANTHROPIC_FOUNDRY_BASE_URL',
    'ANTHROPIC_FOUNDRY_API_KEY', 'ANTHROPIC_FOUNDRY_AUTH_TOKEN',
    'CLAUDE_CODE_HTTP_PROXY', 'CLAUDE_CODE_HTTPS_PROXY', 'CLAUDE_CODE_PROXY_URL',
    'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy',
] as const;

export function resolveAgentLbUrl(env: NodeJS.ProcessEnv = process.env): string {
    const value = env.SAGECONTROL_AGENT_LB_URL ?? DEFAULT_AGENT_LB_URL;
    let url: URL;
    try { url = new URL(value); } catch { throw new Error('Agent LB must use a local HTTP URL.'); }
    if (url.protocol !== 'http:' || !['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname)
        || url.username || url.password || url.search || url.hash || url.pathname !== '/') {
        throw new Error('Agent LB must use a local HTTP URL without a path or credentials.');
    }
    return url.origin;
}

export function subscriptionEnvironmentPins(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
    const pins: Record<string, string> = Object.fromEntries(BLOCKED_ENV.map((name) => [name, '']));
    return {
        ...pins,
        ANTHROPIC_BASE_URL: `${resolveAgentLbUrl(env)}/subscription`,
        ANTHROPIC_AUTH_TOKEN: SUBSCRIPTION_PROXY_TOKEN,
        CLAUDE_CODE_USE_BEDROCK: '0',
        CLAUDE_CODE_USE_VERTEX: '0',
        CLAUDE_CODE_USE_FOUNDRY: '0',
        CLAUDE_CODE_ENABLE_PROXY_AUTH_HELPER: '0',
        NODE_USE_ENV_PROXY: '0',
    };
}

export function createSubscriptionEnvironment(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
    const inherited = Object.fromEntries(Object.entries(env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
    return { ...inherited, ...subscriptionEnvironmentPins(env) };
}
