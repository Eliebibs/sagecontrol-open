import { BROWSER_LOGINS_RPC_METHOD } from '@slopus/happy-wire';
import { createBrowserLoginsHandler } from '@/daemon/browser/login-control';
import type { RpcHandlerManager } from './rpc/RpcHandlerManager';

export function registerBrowserLoginHandlers(manager: RpcHandlerManager): void {
    manager.registerHandler(BROWSER_LOGINS_RPC_METHOD, createBrowserLoginsHandler());
}
