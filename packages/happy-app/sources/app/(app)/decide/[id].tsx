import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePanesStore } from '@/panes/panesStore';
import { requestDecisionFocus } from '@/sync/decisionFocus';

export default function DecideDeepLink() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const router = useRouter();

    React.useEffect(() => {
        if (!id) {
            router.replace('/');
            return;
        }
        const panes = usePanesStore.getState();
        panes.claimSession(id);
        panes.openSession(id);
        requestDecisionFocus(id);
        router.replace(`/session/${encodeURIComponent(id)}`);
    }, [id, router]);

    return null;
}
