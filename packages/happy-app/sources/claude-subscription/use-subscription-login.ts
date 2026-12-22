import { useEffect, useRef, useState } from 'react';
import { apiSocket } from '@/sync/apiSocket';
import {
    SubscriptionLoginController,
    type LoginState,
    type SubscriptionLoginRequest,
    type SubscriptionLoginResponse,
} from './login-controller';

export function useSubscriptionLogin(sessionId: string) {
    const controller = useRef<SubscriptionLoginController | null>(null);
    const [state, setState] = useState<LoginState>({ phase: 'starting' });

    useEffect(() => {
        const current = new SubscriptionLoginController((request) => (
            apiSocket.sessionRPC<SubscriptionLoginResponse, SubscriptionLoginRequest>(
                sessionId, 'claude-subscription-login', request,
            )
        ));
        controller.current = current;
        const unsubscribe = current.subscribe(() => setState(current.getSnapshot()));
        void current.start();
        return () => {
            unsubscribe();
            current.dispose();
            if (controller.current === current) controller.current = null;
        };
    }, [sessionId]);

    return {
        state,
        restart: () => { void controller.current?.start(); },
        complete: (callback: string) => { void controller.current?.complete(callback); },
        cancel: () => controller.current?.dispose(),
    };
}
