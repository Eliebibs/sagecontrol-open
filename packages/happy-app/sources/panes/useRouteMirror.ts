import * as React from 'react';
import { usePathname, useRouter } from 'expo-router';

import { routeTargetSessionId, usePanesStore } from './panesStore';

function sessionIdFromPath(pathname: string | null): string | null {
    if (!pathname) return null;
    const match = pathname.match(/^\/session\/([^/]+)$/);
    return match ? decodeURIComponent(match[1]) : null;
}

export function useRouteMirror(): void {
    const router = useRouter();
    const pathname = usePathname();

    const root = usePanesStore((s) => s.root);
    const focusedLeafId = usePanesStore((s) => s.focusedLeafId);

    const pendingCorrectionRef = React.useRef<string | null>(null);

    React.useEffect(() => {
        const routeSessionId = sessionIdFromPath(pathname);
        if (!routeSessionId) return;

        const target = routeTargetSessionId();
        if (!target || target === routeSessionId) {
            pendingCorrectionRef.current = null;
            return;
        }
        if (pendingCorrectionRef.current === target) return;

        const timer = setTimeout(() => {
            pendingCorrectionRef.current = target;
            router.setParams({ id: target });
        }, 300);
        return () => clearTimeout(timer);
    }, [root, focusedLeafId, pathname, router]);
}
