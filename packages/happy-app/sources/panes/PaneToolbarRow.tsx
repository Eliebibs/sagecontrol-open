import * as React from 'react';
import { OrbitChip } from '@/orbit';
import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves } from '@/panes/paneTree';
import { useLocalSetting } from '@/sync/storage';
import { sync } from '@/sync/sync';
import { QUICK_SENDS } from './quickSends';

function openDoc(sessionId: string, docId: string): void {
    const store = usePanesStore.getState();
    const tab = store.tabs.find((candidate) => candidate.id === store.activeTabId) ?? null;
    const existing = tab ? collectLeaves(tab.root).find((leaf) => leaf.kind === 'doc') : undefined;
    if (existing) {
        store.setPaneDoc(existing.id, docId);
        store.focusLeaf(existing.id);
        return;
    }
    store.addDocPane(sessionId, docId);
}

export const PaneToolbarRow = React.memo(({ sessionId }: { sessionId: string }) => {
    const chips = useLocalSetting('sessionDocChips')?.[sessionId] ?? [];
    const showing = usePanesStore((s) => {
        const tab = s.tabs.find((candidate) => candidate.id === s.activeTabId);
        if (!tab?.root) return null;
        return collectLeaves(tab.root).find((leaf) => leaf.kind === 'doc')?.docId ?? null;
    });
    return (
        <>
            {QUICK_SENDS.map((q) => (
                <OrbitChip key={q.key} label={q.label} icon="send" onPress={() => { void sync.sendMessage(sessionId, q.text, { source: 'chat' }); }} />
            ))}
            {chips.map((chip) => (
                <OrbitChip key={chip.id} label={chip.title} icon="doc" active={showing === chip.id} onPress={() => openDoc(sessionId, chip.id)} />
            ))}
        </>
    );
});
