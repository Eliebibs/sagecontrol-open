import * as React from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { usePanesStore } from '@/panes/panesStore';

export default function AgentDeepLink() {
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
        router.replace(`/session/${encodeURIComponent(id)}`);
    }, [id, router]);

    return null;
}
