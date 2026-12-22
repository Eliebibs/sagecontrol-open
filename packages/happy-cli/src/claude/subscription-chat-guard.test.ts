import { describe, expect, it } from 'vitest';
import { subscriptionChatNotice } from './subscription-chat-guard';

describe('subscription chat guard for old clients', () => {
    it.each(['/login', ' /LOGIN ', `${'a'.repeat(40)}#${'b'.repeat(32)}\ndone`, 'sk-ant-api03-example',
        'https://platform.claude.com/oauth/code/callback?code=private&state=value'])('blocks authentication material without echoing it (%#)', text => {
        const notice = subscriptionChatNotice(text);
        expect(notice).toBeTruthy();
        if (text !== '/login') expect(notice).not.toContain(text);
    });
    it.each(['Fix /login handling', 'Explain why Claude login failed', 'Use subscription accounts', 'Issue#123'])('allows ordinary chat (%#)', text => {
        expect(subscriptionChatNotice(text)).toBeNull();
    });
});
