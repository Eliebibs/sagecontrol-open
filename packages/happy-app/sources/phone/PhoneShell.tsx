import * as React from 'react';
import { ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitText } from '@/orbit';
import { useNeedsYouCount } from '@/components/fleetAttention';
import { SettingsViewWrapper } from '@/components/SettingsViewWrapper';
import { t } from '@/text';
import { FleetHome } from './FleetHome';
import { LoopsTab } from './LoopsTab';
import { NeedsYouBlock } from './NeedsYouBlock';
import { useHydration } from '@/sync/hydration';
import { PHONE_TAB_BAR_LIFT, PhoneTabBar, usePhoneTabBarInset, type PhoneTab } from './PhoneTabBar';

export function InboxTab({ bottomInset }: { bottomInset: number }) {
    const { theme } = useUnistyles();
    const insets = useSafeAreaInsets();
    const s = theme.orbit.space;
    const count = useNeedsYouCount();
    return (
        <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ paddingTop: insets.top + s[2], paddingHorizontal: s[4], paddingBottom: bottomInset + s[4], gap: s[4], flexGrow: 1 }}
            showsVerticalScrollIndicator={false}
        >
            <View style={{ minHeight: theme.orbit.size.touch, justifyContent: 'center' }}>
                <OrbitText variant="title" weight="semibold">{t('phone.tabInbox')}</OrbitText>
            </View>
            {count === 0 ? <OrbitText variant="body" tone="soft">{t('phone.inboxEmpty')}</OrbitText> : <NeedsYouBlock />}
        </ScrollView>
    );
}

export function PhoneShell({ initialTab = 'fleet' }: { initialTab?: PhoneTab }) {
    const { theme } = useUnistyles();
    const [tab, setTab] = React.useState<PhoneTab>(initialTab);
    const [selecting, setSelecting] = React.useState(false);
    const hydration = useHydration();
    const badge = useNeedsYouCount();
    const barInset = usePhoneTabBarInset();
    const contentInset = barInset + PHONE_TAB_BAR_LIFT;

    return (
        <View style={{ flex: 1, backgroundColor: theme.orbit.colors.space }}>
            {tab === 'fleet' ? <FleetHome bottomInset={contentInset} onSelectingChange={setSelecting} /> : null}
            {tab === 'inbox' ? <InboxTab bottomInset={contentInset} /> : null}
            {tab === 'loops' ? <LoopsTab bottomInset={contentInset} /> : null}
            {tab === 'you' ? <SettingsTab bottomInset={contentInset} /> : null}
            <PhoneTabBar active={tab} onChange={setTab} badge={hydration === 'live' ? badge : 0} badgePending={hydration === 'cold'} />
        </View>
    );
}

function SettingsTab({ bottomInset }: { bottomInset: number }) {
    const insets = useSafeAreaInsets();
    return <SettingsViewWrapper topContentInset={insets.top} bottomContentInset={bottomInset} />;
}
