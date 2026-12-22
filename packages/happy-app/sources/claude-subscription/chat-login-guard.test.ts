import { describe, expect, it, vi } from 'vitest';
import { containsClaudeLoginSecret, getChatLoginAction, interceptChatLogin, safeChatDraft } from './chat-login-guard';

const CALLBACK = `${'c'.repeat(48)}#${'s'.repeat(43)}`;

describe('subscription login stays outside chat', () => {
    it.each(['/login', ' /login\n', '/LOGIN'])('intercepts the exact command %j', (text) => {
        expect(getChatLoginAction(text, true)).toBe('login');
    });

    it.each(['Please explain /login', '/login-help', '/login extra', 'hello'])('preserves ordinary text %j', (text) => {
        expect(getChatLoginAction(text, true)).toBeNull();
        expect(safeChatDraft(text)).toBe(text);
    });

    it('keeps other providers’ /login behavior intact', () => {
        expect(getChatLoginAction('/login', false)).toBeNull();
    });

    it.each([
        CALLBACK,
        `${CALLBACK}\n\ndone`,
        `Here is the code: ${CALLBACK}`,
        'https://platform.claude.com/oauth/code/callback?code=private-code&state=private-state',
        'http://localhost:54545/callback?code=private-code&state=private-state',
        'sk-ant-oat01-private_oauth_token',
        'sk-ant-ort01-private_refresh_token',
        'sk-ant-api03-private_api_key',
    ])('blocks pasted credentials from drafts and sends', (text) => {
        expect(containsClaudeLoginSecret(text)).toBe(true);
        expect(safeChatDraft(text)).toBe('');
        expect(getChatLoginAction(text, false)).toBe('blocked-secret');
    });

    it('routes login/code to controls before any model/history/attachment path', () => {
        const send = vi.fn();
        const consumeAttachments = vi.fn();
        const clear = vi.fn();
        const open = vi.fn();
        const submit = (text: string) => {
            if (interceptChatLogin(text, true, { clear, open })) return;
            consumeAttachments();
            send(text);
        };
        submit('/login');
        submit(CALLBACK);
        expect(clear).toHaveBeenCalledTimes(2);
        expect(open.mock.calls).toEqual([[false], [true]]);
        expect(send).not.toHaveBeenCalled();
        expect(consumeAttachments).not.toHaveBeenCalled();
        submit('Continue working');
        expect(send).toHaveBeenCalledExactlyOnceWith('Continue working');
    });
});
