import * as React from 'react';
import { Appearance, Text, View } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { StyleSheet, UnistylesRuntime, useUnistyles } from 'react-native-unistyles';
import { ItemGroup } from '@/components/ItemGroup';
import { PressableSurface } from '@/components/PressableSurface';
import { useLocalSettingMutable } from '@/sync/storage';
import { darkTheme, lightTheme } from '@/theme';
import { t } from '@/text';
import { resolveScheduledTheme } from '@/utils/themeSchedule';

const choices = ['adaptive', 'light', 'dark', 'schedule'] as const;

export function ThemeAppearance() {
    const { theme } = useUnistyles();
    const [preference, setPreference] = useLocalSettingMutable('themePreference');
    function select(next: typeof choices[number]) {
        setPreference(next);
        const adaptive = next === 'adaptive';
        const resolved = adaptive ? (Appearance.getColorScheme() === 'dark' ? 'dark' : 'light')
            : next === 'schedule' ? resolveScheduledTheme(new Date()) : next;
        UnistylesRuntime.setAdaptiveThemes(adaptive);
        if (!adaptive) UnistylesRuntime.setTheme(resolved);
        const color = (resolved === 'dark' ? darkTheme : lightTheme).colors.groupped.background;
        UnistylesRuntime.setRootViewBackgroundColor(color);
        void SystemUI.setBackgroundColorAsync(color);
    }
    return <ItemGroup title={t('settingsAppearance.theme')} footer={t(`settingsAppearance.themeDescriptions.${preference}`)}>
        <View style={styles.options}>
            {choices.map(value => <PressableSurface key={value} onPress={() => select(value)} noScale
                accessibilityRole="radio" accessibilityState={{ checked: preference === value }} aria-checked={preference === value}
                accessibilityLabel={t(`settingsAppearance.themeOptions.${value}`)}
                style={[styles.option, preference === value && { borderColor: theme.colors.accent, backgroundColor: theme.colors.accentMuted }]}>
                <Text style={styles.label}>{t(`settingsAppearance.themeOptions.${value}`)}</Text>
            </PressableSurface>)}
        </View>
    </ItemGroup>;
}
const styles = StyleSheet.create(theme => ({
    options: { padding: theme.spacing.lg, flexDirection: 'row', flexWrap: 'wrap', gap: theme.spacing.sm },
    option: { paddingHorizontal: theme.spacing.lg, paddingVertical: theme.spacing.md, borderWidth: StyleSheet.hairlineWidth, borderColor: theme.colors.border, borderRadius: theme.radius.lg },
    label: { fontFamily: theme.typography.family.sansMedium, fontSize: theme.typography.size.small, color: theme.colors.text },
}));
