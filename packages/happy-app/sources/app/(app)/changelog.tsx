import React, { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MarkdownView } from '@/components/markdown/MarkdownView';
import { getChangelogEntries, getLatestTitle, setLastViewedTitle } from '@/changelog';
import { OrbitText } from '@/orbit/Text';
import { t } from '@/text';

export default function ChangelogScreen() {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const insets = useSafeAreaInsets();
    const entries = getChangelogEntries();

    useEffect(() => {
        const latestTitle = getLatestTitle();
        if (latestTitle) {
            setLastViewedTitle(latestTitle);
        }
    }, []);

    if (entries.length === 0) {
        return (
            <View style={{ flex: 1, backgroundColor: o.colors.space }}>
                <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: o.space[6] }}>
                    <OrbitText variant="body" tone="soft" style={{ textAlign: 'center' }}>
                        {t('changelog.noEntriesAvailable')}
                    </OrbitText>
                </View>
            </View>
        );
    }

    return (
        <View style={{ flex: 1, backgroundColor: o.colors.space }}>
            <ScrollView
                style={{ flex: 1 }}
                contentContainerStyle={{
                    paddingHorizontal: o.space[4],
                    paddingTop: o.space[4],
                    paddingBottom: insets.bottom + o.space[6],
                    maxWidth: 640,
                    alignSelf: 'center',
                    width: '100%',
                }}
                showsVerticalScrollIndicator={false}
            >
                {entries.map((entry) => (
                    <View key={entry.title} style={{ marginBottom: o.space[6], gap: o.space[2] }}>
                        <OrbitText variant="head" weight="semibold">{entry.title}</OrbitText>
                        {entry.summary ? <OrbitText variant="body" tone="soft">{entry.summary}</OrbitText> : null}
                        {entry.markdown ? (
                            <View
                                style={{
                                    backgroundColor: o.colors.panel,
                                    borderRadius: o.radius.card,
                                    borderWidth: 1,
                                    borderColor: o.colors.hairline,
                                    padding: o.space[4],
                                    overflow: 'hidden',
                                }}
                            >
                                <MarkdownView markdown={entry.markdown} />
                            </View>
                        ) : null}
                    </View>
                ))}
            </ScrollView>
        </View>
    );
}
