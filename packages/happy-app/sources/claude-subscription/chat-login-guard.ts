export type ChatLoginAction = 'login' | 'blocked-secret' | null;

const OAUTH_CODE_WITH_STATE = /(?:^|[^A-Za-z0-9_-])[A-Za-z0-9_-]{20,}#[A-Za-z0-9_-]{16,}(?=$|[^A-Za-z0-9_-])/;
const ANTHROPIC_TOKEN = /\bsk-ant-(?:oat\d+|ort\d+|api\d+)-[A-Za-z0-9_-]+/;
const OAUTH_CALLBACK = /https?:\/\/[^\s]+[?&#](?:code|authorization_code)=[^\s&#]+/i;

export function containsClaudeLoginSecret(text: string): boolean {
    return OAUTH_CODE_WITH_STATE.test(text) || ANTHROPIC_TOKEN.test(text) || OAUTH_CALLBACK.test(text);
}

export function getChatLoginAction(text: string, isClaude: boolean): ChatLoginAction {
    if (containsClaudeLoginSecret(text)) return 'blocked-secret';
    if (isClaude && text.trim().toLowerCase() === '/login') return 'login';
    return null;
}

export function safeChatDraft(text: string): string {
    return containsClaudeLoginSecret(text) ? '' : text;
}

export function interceptChatLogin(
    text: string,
    isClaude: boolean,
    controls: { clear: () => void; open: (blockedSecret: boolean) => void },
): boolean {
    const action = getChatLoginAction(text, isClaude);
    if (!action) return false;
    controls.clear();
    controls.open(action === 'blocked-secret');
    return true;
}
