export function subscriptionChatNotice(text: string): string | null {
    if (text.trim().toLowerCase() === '/login') {
        return 'Use /login in the updated Sage Control chat to connect a Claude subscription. If no sign-in form opens, apply the pending desktop update. API keys are not supported.';
    }
    if (/(?:^|[^A-Za-z0-9_-])[A-Za-z0-9_-]{20,}#[A-Za-z0-9_-]{16,}(?=$|[^A-Za-z0-9_-])/.test(text)
        || /\bsk-ant-(?:oat\d+|ort\d+|api\d+)-[A-Za-z0-9_-]+/.test(text)
        || /https?:\/\/[^\s]+[?&#](?:code|authorization_code)=[^\s&#]+/i.test(text)) {
        return 'Sign-in material was blocked from the agent. Enter /login in the updated Sage Control app and paste the new authorization code only in its sign-in form.';
    }
    return null;
}
