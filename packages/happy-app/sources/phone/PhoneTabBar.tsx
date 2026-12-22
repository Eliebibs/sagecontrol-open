import * as React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useUnistyles } from 'react-native-unistyles';

import { Glass, OrbitIcon, OrbitPressable, OrbitText, type OrbitIconName } from '@/orbit';
import { t } from '@/text';

export type PhoneTab = 'fleet' | 'inbox' | 'loops' | 'you';

export const PHONE_TAB_BAR_HEIGHT = 56;
export const PHONE_TAB_BAR_LIFT = 12;

export function usePhoneTabBarInset(): number {
    const { bottom } = useSafeAreaInsets();
    return bottom + PHONE_TAB_BAR_LIFT + PHONE_TAB_BAR_HEIGHT;
}

const TABS: Array<{ id: PhoneTab; icon: OrbitIconName; label: () => string }> = [
    { id: 'fleet', icon: 'project', label: () => t('phone.tabFleet') },
    { id: 'inbox', icon: 'inbox', label: () => t('phone.tabInbox') },
    { id: 'loops', icon: 'loop', label: () => t('phone.tabLoops') },
    { id: 'you', icon: 'you', label: () => t('phone.tabYou') },
];

export function PhoneTabBar({ active, onChange, badge, badgePending }: { active: PhoneTab; onChange: (tab: PhoneTab) => void; badge: number; badgePending?: boolean }) {
    const { theme } = useUnistyles();
    const { bottom } = useSafeAreaInsets();
    const c = theme.orbit.colors;
    return (
        <View
            pointerEvents="box-none"
            style={{ position: 'absolute', left: theme.orbit.space[4], right: theme.orbit.space[4], bottom: bottom + PHONE_TAB_BAR_LIFT }}
        >
            <Glass radius="float" strong>
                <View style={{ height: PHONE_TAB_BAR_HEIGHT, flexDirection: 'row' }} accessibilityRole="tablist">
                    {TABS.map((tab) => {
                        const selected = tab.id === active;
                        const tone = selected ? 'core' : 'soft';
                        return (
                            <OrbitPressable
                                key={tab.id}
                                onPress={() => { if (!selected) onChange(tab.id); }}
                                accessibilityRole="tab"
                                accessibilityLabel={tab.label()}
                                style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 2 }}
                            >
                                <View>
                                    <OrbitIcon name={tab.icon} tone={tone} />
                                    {tab.id === 'inbox' && badgePending ? (
                                        <View
                                            testID="badge-skeleton"
                                            style={{ position: 'absolute', top: -4, right: -10, width: 16, height: 16, borderRadius: theme.orbit.radius.round, backgroundColor: c.skeleton }}
                                        />
                                    ) : null}
                                    {tab.id === 'inbox' && badge > 0 ? (
                                        <View
                                            accessibilityLabel={String(badge)}
                                            style={{
                                                position: 'absolute', top: -4, right: -10, minWidth: 16, height: 16, paddingHorizontal: 4,
                                                borderRadius: theme.orbit.radius.round, backgroundColor: c.needsYou,
                                                alignItems: 'center', justifyContent: 'center',
                                            }}
                                        >
                                            <OrbitText variant="micro" weight="semibold" style={{ color: c.space }}>{badge > 99 ? '99+' : String(badge)}</OrbitText>
                                        </View>
                                    ) : null}
                                </View>
                                <OrbitText variant="micro" tone={tone} weight={selected ? 'semibold' : 'regular'}>{tab.label()}</OrbitText>
                            </OrbitPressable>
                        );
                    })}
                </View>
            </Glass>
        </View>
    );
}
