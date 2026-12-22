import { getEncoding } from 'js-tiktoken';

let encoding: ReturnType<typeof getEncoding> | undefined;
export const CONTEXT_TOKEN_BUDGET = { codex: 160_000, claude: 600_000 } as const;
export function countContextTokens(text: string, provider: 'claude' | 'codex' = 'codex'): number {
    encoding ??= getEncoding('o200k_base');
    let count = 0;
    for (let offset = 0; offset < text.length; offset += 2048) {
        count += encoding.encode(text.slice(offset, offset + 2048), [], []).length + 1;
    }
    return provider === 'claude' ? Math.ceil(count * 1.3) : count;
}

export function contextFits(text: string, provider: 'claude' | 'codex', budget: number = CONTEXT_TOKEN_BUDGET[provider]): boolean {
    return countContextTokens(text, provider) <= budget;
}
