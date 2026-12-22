import { useCallback, useEffect, useRef } from 'react';
import { Modal } from '@/modal';
import { interceptChatLogin } from './chat-login-guard';

export function useChatLogin(sessionId: string, isClaude: boolean) {
    const modalId = useRef<string | null>(null);
    useEffect(() => () => {
        if (modalId.current) Modal.hide(modalId.current);
        modalId.current = null;
    }, [sessionId]);

    return useCallback((text: string, clear: () => void) => interceptChatLogin(text, isClaude, {
        clear,
        open: (blockedSecret) => {
            if (modalId.current) return;
            const { ClaudeSubscriptionLoginDialog } = require('./ClaudeSubscriptionLoginDialog') as typeof import('./ClaudeSubscriptionLoginDialog');
            const openedId = Modal.show({
                component: ClaudeSubscriptionLoginDialog,
                props: { sessionId, blockedSecret, onDismiss: () => {
                    if (modalId.current === openedId) modalId.current = null;
                } },
            });
            modalId.current = openedId;
        },
    }), [sessionId, isClaude]);
}
