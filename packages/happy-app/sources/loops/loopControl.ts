import { loopCancelRPC, loopPauseRPC, loopResumeRPC } from '@/sync/ops';

import { loopsStore, type Loop } from './loopsStore';

export function pauseLoop(loop: Loop): Promise<unknown> {
    loopsStore.getState().upsertLoop({ ...loop, state: 'paused', nextFireAt: null });
    return loopPauseRPC(loop.machineId, loop.id)
        .then((r) => { if (!r.ok) console.warn('[loops] pause rejected', loop.id, r.error); });
}

export function resumeLoop(loop: Loop): Promise<unknown> {
    loopsStore.getState().upsertLoop({ ...loop, state: 'armed' });
    return loopResumeRPC(loop.machineId, loop.id)
        .then((r) => { if (!r.ok) console.warn('[loops] resume rejected', loop.id, r.error); });
}

export function cancelLoop(loop: Loop): Promise<unknown> {
    loopsStore.getState().upsertLoop({ ...loop, state: 'cancelled', nextFireAt: null });
    return loopCancelRPC(loop.machineId, loop.id)
        .then((r) => { if (!r.ok) console.warn('[loops] cancel rejected', loop.id, r.error); });
}
