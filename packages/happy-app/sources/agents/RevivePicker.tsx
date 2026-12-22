import * as React from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';
import { Glass } from '@/orbit/Glass';
import { Hairline } from '@/orbit/Hairline';
import { OrbitChip } from '@/orbit/Chip';
import { OrbitIcon } from '@/orbit/Icon';
import { OrbitRow } from '@/orbit/Row';
import { OrbitText } from '@/orbit/Text';
import { OrbitButton } from '@/orbit/Button';
import { usePanesStore, tabLabel } from '@/panes/panesStore';
import { collectLeaves } from '@/panes/paneTree';
import { t } from '@/text';
import type { AgentCard, AgentProvider } from './agentsStore';

const PROVIDERS: { key: AgentProvider; label: string }[] = [
    { key: 'claude', label: 'Claude' },
    { key: 'codex', label: 'Codex' },
    { key: 'kimi', label: 'Kimi' },
];

function SheetFrame({ onDismiss, dismissLabel, children }: { onDismiss: () => void; dismissLabel: string; children: React.ReactNode }) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    return (
        <View style={[StyleSheet.absoluteFill, { justifyContent: 'flex-end' }]}>
            <Pressable style={[StyleSheet.absoluteFill, { backgroundColor: o.colors.scrim }]} onPress={onDismiss} accessibilityLabel={dismissLabel} />
            <View style={{ width: '100%', maxWidth: 640, alignSelf: 'center' }}>
                <Glass radius="sheet" style={{ borderBottomLeftRadius: 0, borderBottomRightRadius: 0 }}>
                    <View style={{ padding: o.space[4], paddingBottom: o.space[5], gap: o.space[2] }}>
                        {children}
                    </View>
                </Glass>
            </View>
        </View>
    );
}

function Label({ children }: { children: string }) {
    const { theme } = useUnistyles();
    return (
        <View style={{ paddingTop: theme.orbit.space[2] }}>
            <OrbitText variant="micro" tone="soft" weight="semibold" uppercase>{children}</OrbitText>
        </View>
    );
}

function tabSubtitle(count: number): string {
    return count === 1 ? t('revivePicker.oneAgent') : t('revivePicker.nAgents', { count });
}

export function RevivePicker({
    card,
    tabs,
    onCancel,
    onConfirm,
}: {
    card: AgentCard;
    tabs: ReturnType<typeof usePanesStore.getState>['tabs'];
    onCancel: () => void;
    onConfirm: (card: AgentCard, provider: AgentProvider, targetTabId: string) => void;
}) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const [provider, setProvider] = React.useState<AgentProvider>(card.provider);
    const tabItems = React.useMemo(() => ([
        { key: '__new__', label: t('revivePicker.newSpace'), sub: t('revivePicker.newSpaceSub'), icon: 'plus' as const },
        ...tabs.map((tab, i) => ({
            key: tab.id,
            label: tabLabel(tab, i),
            sub: tabSubtitle(collectLeaves(tab.root).length),
            icon: 'split' as const,
        })),
    ]), [tabs]);
    const isRebirth = provider !== card.provider;

    return (
        <SheetFrame onDismiss={onCancel} dismissLabel="Dismiss revive">
            <OrbitText variant="head" weight="semibold" numberOfLines={1}>{t('revivePicker.resume', { name: card.name || t('sidebar.untitledAgent') })}</OrbitText>
            {card.modelMode ? (
                <OrbitText variant="label" tone="soft" numberOfLines={1}>{t('revivePicker.previouslyRan', { provider: card.provider, mode: card.modelMode })}</OrbitText>
            ) : null}
            <ScrollView style={{ maxHeight: 220, flexGrow: 0 }} accessibilityLabel="Agent identity">
                <Label>{t('revivePicker.charter')}</Label>
                <View accessibilityLabel="Agent charter">
                    <OrbitText variant="label">{card.charter?.trim() || t('guildRow.noCharter')}</OrbitText>
                </View>
                {card.tags.length > 0 ? (
                    <>
                        <Label>{t('revivePicker.tags')}</Label>
                        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: o.space[1] }} accessibilityLabel="Agent tags">
                            {card.tags.map((tag) => <OrbitChip key={tag} label={tag} />)}
                        </View>
                    </>
                ) : null}
                {card.digest?.trim() ? (
                    <>
                        <Label>{t('revivePicker.digest')}</Label>
                        <View accessibilityLabel="Agent digest"><OrbitText variant="label">{card.digest.trim()}</OrbitText></View>
                    </>
                ) : null}
                {card.filesTouched.length > 0 ? (
                    <>
                        <Label>{t('revivePicker.touched')}</Label>
                        {card.filesTouched.slice(-8).reverse().map((f) => (
                            <OrbitText key={f} variant="mono" tone="soft" numberOfLines={1}>{f}</OrbitText>
                        ))}
                        {card.filesTouched.length > 8 ? (
                            <OrbitText variant="label" tone="faint">{t('revivePicker.more', { count: card.filesTouched.length - 8 })}</OrbitText>
                        ) : null}
                    </>
                ) : null}
                <View style={{ paddingTop: o.space[2] }} accessibilityLabel="Agent lineage">
                    <OrbitText variant="label" tone="faint">
                        {card.lineage.length === 1 ? t('revivePicker.oneEpisode') : t('revivePicker.nEpisodes', { count: card.lineage.length })}
                        {card.wiki ? ` · wiki: ${card.wiki.path}` : ''}
                    </OrbitText>
                </View>
            </ScrollView>
            <Hairline />
            <Label>{t('revivePicker.provider')}</Label>
            <View style={{ flexDirection: 'row', gap: o.space[2] }}>
                {PROVIDERS.map((p) => (
                    <OrbitChip
                        key={p.key}
                        label={p.key === card.provider ? `${p.label} · ${t('revivePicker.resumeHint')}` : p.label}
                        active={provider === p.key}
                        onPress={() => setProvider(p.key)}
                    />
                ))}
            </View>
            <OrbitText variant="label" tone="soft">
                {isRebirth ? t('revivePicker.rebirth') : t('revivePicker.warmResume')}
            </OrbitText>
            <Label>{t('revivePicker.openIn')}</Label>
            <ScrollView style={{ maxHeight: 240 }} keyboardShouldPersistTaps="handled">
                {tabItems.map((item) => (
                    <View key={item.key} accessibilityLabel={`Resume in ${item.label}`}>
                        <OrbitRow
                            leading={<OrbitIcon name={item.icon} tone="soft" />}
                            title={item.label}
                            subtitle={item.sub}
                            trailing={<OrbitIcon name="chevronRight" size={o.size.iconSmall} tone="faint" />}
                            onPress={() => onConfirm(card, provider, item.key)}
                        />
                    </View>
                ))}
            </ScrollView>
        </SheetFrame>
    );
}

export function TabPicker({
    title,
    tabs,
    onCancel,
    onPick,
}: {
    title: string;
    tabs: ReturnType<typeof usePanesStore.getState>['tabs'];
    onCancel: () => void;
    onPick: (target: { tabId: string } | { newTab: true }) => void;
}) {
    const { theme } = useUnistyles();
    const o = theme.orbit;
    const tabItems = React.useMemo(() => tabs.map((tab, i) => ({
        key: tab.id,
        label: tabLabel(tab, i),
        sub: tabSubtitle(collectLeaves(tab.root).length),
    })), [tabs]);
    return (
        <SheetFrame onDismiss={onCancel} dismissLabel="Dismiss tab picker">
            <OrbitText variant="head" weight="semibold" numberOfLines={1}>{title}</OrbitText>
            <Label>{t('revivePicker.openIn')}</Label>
            <ScrollView style={{ maxHeight: 240 }} keyboardShouldPersistTaps="handled">
                <View accessibilityLabel="Open in a new tab">
                    <OrbitRow
                        leading={<OrbitIcon name="plus" tone="soft" />}
                        title={t('revivePicker.newSpace')}
                        subtitle={t('revivePicker.newSpaceSub')}
                        trailing={<OrbitIcon name="chevronRight" size={o.size.iconSmall} tone="faint" />}
                        onPress={() => onPick({ newTab: true })}
                    />
                </View>
                {tabItems.map((item) => (
                    <View key={item.key} accessibilityLabel={`Open in ${item.label}`}>
                        <OrbitRow
                            leading={<OrbitIcon name="split" tone="soft" />}
                            title={item.label}
                            subtitle={item.sub}
                            trailing={<OrbitIcon name="chevronRight" size={o.size.iconSmall} tone="faint" />}
                            onPress={() => onPick({ tabId: item.key })}
                        />
                    </View>
                ))}
            </ScrollView>
            <View style={{ alignItems: 'flex-end' }}>
                <OrbitButton variant="quiet" label={t('common.cancel')} onPress={onCancel} accessibilityLabel="Cancel" />
            </View>
        </SheetFrame>
    );
}
