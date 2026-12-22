import { closePaneWithConfirm } from './confirmClose';
import { usePanesStore } from './panesStore';

export function closePaneAndStopSession(leafId: string): void {
    closePaneWithConfirm(leafId);
}

export function closeFocusedPaneAndStopSession(): void {
    const { focusedLeafId } = usePanesStore.getState();
    if (focusedLeafId) closePaneWithConfirm(focusedLeafId);
}
