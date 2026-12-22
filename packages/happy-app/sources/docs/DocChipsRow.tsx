import * as React from 'react';
import { Pressable, View } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';

import { Text } from '@/components/StyledText';
import { hapticsLight } from '@/components/haptics';
import { useLocalSetting } from '@/sync/storage';
import { usePanesStore } from '@/panes/panesStore';
import { collectLeaves, findLeaf } from '@/panes/paneTree';

import type { DocChip } from './docChips';

function openChip(sessionId: string, docId: string): void {
    const store = usePanesStore.getState();
    const tab = store.tabs.find((t) => t.id === store.activeTabId) ?? null;
    const existing = tab ? collectLeaves(tab.root).find((leaf) => leaf.kind === 'doc') : undefined;

    if (existing) {
        store.setPaneDoc(existing.id, docId);
        store.focusLeaf(existing.id);
        return;
    }
    store.addDocPane(sessionId, docId);
}

function DocChipButton({ sessionId, chip }: { sessionId: string; chip: DocChip }) {
    const showing = usePanesStore((s) => {
        const tab = s.tabs.find((t) => t.id === s.activeTabId);
        if (!tab?.root) return null;
        const leaf = collectLeaves(tab.root).find((candidate) => candidate.kind === 'doc');
        return leaf?.docId ?? null;
    });
    const on = showing === chip.id;

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open ${chip.title}`}
            accessibilityState={{ selected: on }}
            onPress={() => {
                hapticsLight();
                openChip(sessionId, chip.id);
            }}
            style={({ pressed }) => [stylesheet.item, pressed && stylesheet.itemPressed]}
        >
            <Text style={[stylesheet.title, on && stylesheet.titleActive]} numberOfLines={1}>
                {chip.title}
            </Text>
        </Pressable>
    );
}

export function DocChipsRow({ sessionId }: { sessionId: string }) {
    const perSession = useLocalSetting('sessionDocChips');
    const chips = perSession?.[sessionId] ?? [];
    if (!chips.length) return null;
    return (
        <View style={stylesheet.row} accessibilityLabel="Documents from this agent">
            {chips.map((chip) => (
                <DocChipButton key={chip.id} sessionId={sessionId} chip={chip} />
            ))}
        </View>
    );
}

const stylesheet = StyleSheet.create((theme) => ({
    row: {
        flexDirection: 'row',
        alignItems: 'center',
        flexWrap: 'wrap',
        gap: theme.spacing.md,
        paddingBottom: theme.spacing.xs,
    },
    item: {
        paddingVertical: theme.spacing.xs / 2,
    },
    itemPressed: {
        opacity: 0.6,
    },
    title: {
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.sans,
        fontWeight: '600',
        textDecorationLine: 'underline',
        color: theme.colors.textSecondary,
    },
    titleActive: {
        color: theme.colors.textLink,
    },
}));
