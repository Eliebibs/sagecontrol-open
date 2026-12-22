import * as React from 'react';
import { View } from 'react-native';
import { useUnistyles } from 'react-native-unistyles';

import { OrbitChip, OrbitIcon, OrbitPressable, OrbitText } from '@/orbit';
import { storage, useLocalSetting } from '@/sync/storage';
import { t } from '@/text';
import { PaneToolbarRow } from '@/panes/PaneToolbarRow';
import { FAVORITE_SKILLS, type SkillSection } from './skillPills';

const SECTIONS: readonly { section: SkillSection; label: string }[] = [
    { section: 'tools', label: 'tools' },
    { section: 'work', label: 'work' },
];

function toggleSkill(sessionId: string, key: string) {
    const cur = storage.getState().localSettings.sessionSkillPills ?? {};
    const armed = new Set(cur[sessionId] ?? []);
    if (armed.has(key)) armed.delete(key); else armed.add(key);
    storage.getState().applyLocalSettings({ sessionSkillPills: { ...cur, [sessionId]: [...armed] } });
}

export function SkillPillsRow({ sessionId }: { sessionId: string }) {
    const { theme } = useUnistyles();
    const s = theme.orbit.space;
    const [expanded, setExpanded] = React.useState(false);
    React.useEffect(() => setExpanded(false), [sessionId]);
    const perSession = useLocalSetting('sessionSkillPills');
    const armed = perSession?.[sessionId] ?? [];
    const label = armed.length > 0 ? t('stage.composer.skillsArmed', { count: armed.length }) : t('stage.composer.skills');

    return (
        <View style={{ gap: s[2] }} accessibilityLabel={t('components.skillPills.favorites')}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: s[2], paddingHorizontal: s[1] }}>
                <OrbitPressable
                    onPress={() => setExpanded((v) => !v)}
                    hover
                    hoverColor={theme.orbit.colors.raised}
                    accessibilityLabel={t('components.skillPills.favorites')}
                    style={{ height: 24, flexDirection: 'row', alignItems: 'center', gap: s[1], paddingHorizontal: s[1], borderRadius: theme.orbit.radius.chip }}
                >
                    <OrbitIcon name="sage" size={theme.orbit.size.iconSmall} tone={armed.length > 0 ? 'core' : 'faint'} />
                    <OrbitText variant="label" weight="semibold" tone={armed.length > 0 ? 'core' : 'soft'}>{label}</OrbitText>
                    <OrbitIcon name={expanded ? 'chevronUp' : 'chevronDown'} size={theme.orbit.size.iconSmall - 4} tone="faint" />
                </OrbitPressable>
                <PaneToolbarRow sessionId={sessionId} />
            </View>
            {expanded ? (
                <View style={{ gap: s[2], paddingHorizontal: s[1] }}>
                    {SECTIONS.map(({ section, label: sectionLabel }) => {
                        const skills = FAVORITE_SKILLS.filter((sk) => sk.section === section);
                        if (skills.length === 0) return null;
                        return (
                            <View key={section} style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: s[2] }} accessibilityLabel={`${sectionLabel} skills`}>
                                <OrbitText variant="micro" tone="faint" uppercase weight="semibold">{sectionLabel}</OrbitText>
                                {skills.map((skill) => (
                                    <OrbitChip
                                        key={skill.key}
                                        label={skill.label}
                                        icon="sage"
                                        active={armed.includes(skill.key)}
                                        onPress={() => toggleSkill(sessionId, skill.key)}
                                    />
                                ))}
                            </View>
                        );
                    })}
                </View>
            ) : null}
        </View>
    );
}
