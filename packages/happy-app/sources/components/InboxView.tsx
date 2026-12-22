import * as React from 'react';
import { NativeScrollEvent, NativeSyntheticEvent, ScrollView, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitText } from '@/orbit';
import { t } from '@/text';
import { layout } from '@/components/layout';
import { NeedsYouBlock } from '@/phone/NeedsYouBlock';
import { UpdateRow } from '@/phone/UpdateRow';
import { useNeedsYouCount } from './fleetAttention';

interface InboxViewProps {
    topContentInset?: number;
    bottomContentInset?: number;
    onScroll?: (event: NativeSyntheticEvent<NativeScrollEvent>) => void;
}

export const InboxView = React.memo(({ topContentInset = 0, bottomContentInset = 0, onScroll }: InboxViewProps) => {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const count = useNeedsYouCount();

    return (
        <ScrollView
            style={{ flex: 1, backgroundColor: theme.orbit.colors.space }}
            contentContainerStyle={{
                maxWidth: layout.maxWidth, alignSelf: 'center', width: '100%',
                paddingTop: topContentInset + s[4], paddingHorizontal: s[4], paddingBottom: bottomContentInset + s[4], gap: s[4], flexGrow: 1,
            }}
            onScroll={onScroll}
            scrollEventThrottle={16}
        >
            <View style={{ minHeight: theme.orbit.size.touch, justifyContent: 'center' }}>
                <OrbitText variant="title" weight="semibold">{t('phone.tabInbox')}</OrbitText>
            </View>
            <UpdateRow />
            {count === 0 ? <OrbitText variant="body" tone="soft">{t('phone.inboxEmpty')}</OrbitText> : <NeedsYouBlock />}
        </ScrollView>
    );
});
