export function isCuratedMcpSession(env: NodeJS.ProcessEnv = process.env): boolean {
    return env.HAPPY_CURATED_MCP === '1';
}
