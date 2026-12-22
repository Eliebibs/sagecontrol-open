import * as React from 'react';

import { usePanesStore } from '@/panes/panesStore';

import { setDocFocusHandler, type DocMeta } from './docStore';
import { shouldHonourDocFocus } from './shouldHonourDocFocus';

const DEFERRED_RECHECK_MS = 2_000;

export function useDocFocusRequests(leafId: string, sessionId: string): void {
    const setPaneDoc = usePanesStore((s) => s.setPaneDoc);
    const lastInteractionAt = React.useRef(0);
    const deferred = React.useRef<DocMeta | null>(null);

    const currentDocId = React.useCallback((): string | undefined => {
        const store = usePanesStore.getState();
        for (const tab of store.tabs) {
            if (!tab.root) continue;
            const stack = [tab.root];
            while (stack.length) {
                const node = stack.pop()!;
                if (node.type === 'leaf') {
                    if (node.id === leafId) return node.docId;
                } else {
                    stack.push(...node.children);
                }
            }
        }
        return undefined;
    }, [leafId]);

    const apply = React.useCallback((meta: DocMeta) => {
        if (!shouldHonourDocFocus({
            currentDocId: currentDocId(),
            incomingDocId: meta.id,
            msSinceInteraction: Date.now() - lastInteractionAt.current,
        })) {
            deferred.current = meta;
            return;
        }
        deferred.current = null;
        setPaneDoc(leafId, meta.id);
    }, [currentDocId, leafId, setPaneDoc]);

    React.useEffect(() => {
        setDocFocusHandler((incomingSessionId, meta) => {
            if (incomingSessionId !== sessionId) return;
            apply(meta);
        });
        return () => setDocFocusHandler(null);
    }, [apply, sessionId]);

    React.useEffect(() => {
        const timer = setInterval(() => {
            const pending = deferred.current;
            if (!pending) return;
            apply(pending);
        }, DEFERRED_RECHECK_MS);
        return () => clearInterval(timer);
    }, [apply]);

    React.useEffect(() => {
        if (typeof window === 'undefined' || !window.addEventListener) return;
        const note = () => { lastInteractionAt.current = Date.now(); };
        window.addEventListener('pointerdown', note, { passive: true });
        window.addEventListener('keydown', note);
        return () => {
            window.removeEventListener('pointerdown', note);
            window.removeEventListener('keydown', note);
        };
    }, []);
}
