import * as React from 'react';
import { View } from 'react-native';
import Animated, { FadeIn, FadeOut, LinearTransition } from 'react-native-reanimated';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitIcon, OrbitText } from '@/orbit';
import { decidePermission } from '@/sync/decide';
import { storage } from '@/sync/storage';
import { useInboxAttention, type FleetEntry } from '@/components/fleetAttention';
import { useHydration } from '@/sync/hydration';
import { t } from '@/text';
import { DecisionCard } from './DecisionCard';
import { entryKey, mergeReceipts, requestDetail, type Receipt } from './needsYou';
import { useOpenAgent } from './usePhoneFleet';

const RECEIPT_MS = 1500;

function keyOf(e: FleetEntry): string {
    return entryKey(e.sessionId, e.attention === 'blocked' ? e.pendingRequest?.requestId : null);
}

function ReceiptRow({ receipt }: { receipt: Receipt }) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const allowed = receipt.kind === 'allowed';
    return (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: s[2], paddingHorizontal: s[4], height: theme.orbit.size.touch }}>
            <OrbitIcon name={allowed ? 'allow' : 'deny'} tone={allowed ? 'core' : 'soft'} />
            <OrbitText variant="label" tone="soft" numberOfLines={1}>
                {receipt.name} · {allowed ? t('phone.allowedReceipt') : t('phone.deniedReceipt')}
            </OrbitText>
        </View>
    );
}

function dismissEntry(entry: FleetEntry): void {
    const st = storage.getState();
    if (entry.attention !== 'blocked') { st.markSessionRead(entry.sessionId); return; }
    const id = entry.pendingRequest?.requestId;
    if (!id) return;
    const cur = st.localSettings.inboxSnoozedRequestIds ?? [];
    if (!cur.includes(id)) st.applyLocalSettings({ inboxSnoozedRequestIds: [...cur, id] });
}

export function NeedsYouBlock() {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const { needsYou } = useInboxAttention();
    const openAgent = useOpenAgent();
    const hydration = useHydration();
    const [receipts, setReceipts] = React.useState<Receipt[]>([]);
    const timers = React.useRef<Array<ReturnType<typeof setTimeout>>>([]);
    React.useEffect(() => () => { timers.current.forEach(clearTimeout); }, []);

    const entries = React.useMemo(() => needsYou.map((e) => ({ key: keyOf(e), entry: e })), [needsYou]);
    const items = React.useMemo(() => mergeReceipts(entries, receipts), [entries, receipts]);

    const decide = React.useCallback(async (entry: FleetEntry, index: number, decision: 'allow' | 'deny'): Promise<boolean> => {
        const req = entry.pendingRequest;
        if (!req) return false;
        try {
            await decidePermission({ sessionId: entry.sessionId, requestId: req.requestId, decision, tool: req.tool });
        } catch {
            return false;
        }
        const key = keyOf(entry);
        setReceipts((r) => [...r.filter((x) => x.key !== key), { key, kind: decision === 'allow' ? 'allowed' : 'denied', name: entry.name, index }]);
        timers.current.push(setTimeout(() => setReceipts((r) => r.filter((x) => x.key !== key)), RECEIPT_MS));
        return true;
    }, []);

    if (hydration !== 'live' || items.length === 0) return null;

    return (
        <View style={{ gap: s[3] }}>
            {items.map((item, index) => (
                <Animated.View
                    key={item.key}
                    layout={LinearTransition.duration(theme.orbit.motion.duration.move)}
                    entering={FadeIn.duration(theme.orbit.motion.duration.enter)}
                    exiting={FadeOut.duration(theme.orbit.motion.duration.move)}
                >
                    {item.type === 'receipt' ? <ReceiptRow receipt={item.receipt} /> : (
                        <DecisionCard
                            name={item.entry.name}
                            project={item.entry.project}
                            state={item.entry.attention === 'blocked' ? 'needsYou' : 'readyUnread'}
                            tool={item.entry.attention === 'blocked' ? item.entry.pendingRequest?.tool ?? null : null}
                            detail={requestDetail(item.entry.pendingRequest?.toolInput).raw}
                            description={requestDetail(item.entry.pendingRequest?.toolInput).description}
                            outcome={item.entry.attention === 'blocked' ? undefined : item.entry.outcome}
                            onDismiss={() => dismissEntry(item.entry)}
                            canDecide={item.entry.attention === 'blocked' && !!item.entry.pendingRequest}
                            onOpen={() => openAgent(item.entry.tabId, item.entry.leaf.id, item.entry.sessionId)}
                            onAllow={() => decide(item.entry, index, 'allow')}
                            onDeny={() => decide(item.entry, index, 'deny')}
                        />
                    )}
                </Animated.View>
            ))}
        </View>
    );
}
