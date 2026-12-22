import { RpcHandlerManager } from "@/api/rpc/RpcHandlerManager";
import { logger } from "@/lib";

interface KillSessionRequest {
    expectHostPid?: number;
}

interface KillSessionResponse {
    success: boolean;
    message: string;
}

export function registerKillSessionHandler(
    rpcHandlerManager: RpcHandlerManager,
    killThisHappy: () => Promise<void>
) {
    rpcHandlerManager.registerHandler<KillSessionRequest, KillSessionResponse>('killSession', async (params) => {
        const expectHostPid = params?.expectHostPid;
        if (typeof expectHostPid === 'number' && expectHostPid !== process.pid) {
            logger.debug(`Kill session request IGNORED: aimed at pid ${expectHostPid}, we are ${process.pid} (stale kill for a previous incarnation)`);
            return {
                success: false,
                message: `Stale kill: target pid ${expectHostPid} is not this process (${process.pid})`
            };
        }

        logger.debug(`Kill session request received (expectHostPid=${expectHostPid ?? 'none'}, pid=${process.pid})`);

        // This will start the cleanup process
        void killThisHappy();

        // We should still be able to respond the the client, though they
        // should optimistically assume the session is dead.
        return {
            success: true,
            message: 'Killing happy-cli process'
        };
    });
}
