import { ThemeAppearance } from '@/panes/ThemeAppearance';
import { Ionicons } from '@expo/vector-icons';
import { Item } from '@/components/Item';
import { ItemGroup } from '@/components/ItemGroup';
import { ItemList } from '@/components/ItemList';
import { useSettingMutable } from '@/sync/storage';
import { useRouter } from 'expo-router';
import * as Localization from 'expo-localization';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { Switch } from '@/components/Switch';
import { Platform, Pressable, Text, View } from 'react-native';
import { SESSION_STATUS_BAR_DISPLAY_MODES, type SessionStatusBarDisplay } from '@/sync/settings';
import { t, getLanguageNativeName, SUPPORTED_LANGUAGES } from '@/text';
import {
    normalizeUserMessageBubbleColor,
    resolveUserMessageBubbleColor,
    resolveUserMessageBubbleGlassColor,
    USER_MESSAGE_BUBBLE_COLORS,
    type UserMessageBubbleColor,
} from '@/utils/userMessageBubbleColor';
import * as React from 'react';
import { MobileGlassSurface } from '@/components/MobileGlass';
import { AnimatedCollapsible } from '@/components/AnimatedOverlay';

// Define known avatar styles for this version of the app
type KnownAvatarStyle = 'pixelated' | 'gradient' | 'brutalist';

const isKnownAvatarStyle = (style: string): style is KnownAvatarStyle => {
    return style === 'pixelated' || style === 'gradient' || style === 'brutalist';
};

const getUserMessageBubbleColorLabel = (color: UserMessageBubbleColor): string => {
    switch (color) {
        case 'blue':
            return t('settingsAppearance.userMessageBubbleColorOptions.blue');
        case 'green':
            return t('settingsAppearance.userMessageBubbleColorOptions.green');
        case 'purple':
            return t('settingsAppearance.userMessageBubbleColorOptions.purple');
        case 'rose':
            return t('settingsAppearance.userMessageBubbleColorOptions.rose');
        case 'sand':
            return t('settingsAppearance.userMessageBubbleColorOptions.sand');
        case 'gray':
            return t('settingsAppearance.userMessageBubbleColorOptions.gray');
    }
};

const getSessionStatusDisplayLabel = (mode: SessionStatusBarDisplay): string => {
    switch (mode) {
        case 'hidden':
            return t('settingsAppearance.sessionStatusDisplayOptions.hidden');
        case 'above':
            return t('settingsAppearance.sessionStatusDisplayOptions.above');
        case 'below':
            return t('settingsAppearance.sessionStatusDisplayOptions.below');
    }
};

const getSessionStatusDisplayIcon = (mode: SessionStatusBarDisplay): React.ComponentProps<typeof Ionicons>['name'] => {
    switch (mode) {
        case 'hidden':
            return 'eye-off-outline';
        case 'above':
            return 'chevron-up-outline';
        case 'below':
            return 'chevron-down-outline';
    }
};

function BubbleColorPreview({ color }: { color: UserMessageBubbleColor }) {
    const { theme } = useUnistyles();
    const styles = stylesheet;
    const palette = resolveUserMessageBubbleColor(color, theme.dark);
    const glassPalette = resolveUserMessageBubbleGlassColor(color, theme.dark);
    const glassEnabled = Platform.OS !== 'web';

    return (
        <MobileGlassSurface
            enabled={glassEnabled}
            tintColor={glassEnabled ? glassPalette.tint : undefined}
            style={[
                styles.bubblePreview,
                {
                    backgroundColor: glassEnabled ? glassPalette.background : palette.background,
                    borderColor: glassEnabled ? glassPalette.border : palette.border,
                },
            ]}
        >
            <View style={[styles.bubblePreviewLine, { backgroundColor: palette.indicator, width: 18 }]} />
            <View style={[styles.bubblePreviewLine, { backgroundColor: palette.indicator, width: 26 }]} />
        </MobileGlassSurface>
    );
}

function BubbleColorDropdownValue(props: {
    color: UserMessageBubbleColor;
    label: string;
    expanded: boolean;
}) {
    const { theme } = useUnistyles();
    const styles = stylesheet;

    return (
        <View style={styles.dropdownValue}>
            <BubbleColorPreview color={props.color} />
            <Text style={styles.dropdownValueText} numberOfLines={1}>
                {props.label}
            </Text>
            <Ionicons
                name={props.expanded ? 'chevron-up' : 'chevron-down'}
                size={theme.orbit.size.icon}
                color={theme.orbit.colors.inkFaint}
            />
        </View>
    );
}

function StatusDisplayDropdownValue(props: {
    mode: SessionStatusBarDisplay;
    expanded: boolean;
}) {
    const { theme } = useUnistyles();
    const styles = stylesheet;

    return (
        <View style={styles.dropdownValue}>
            <Text style={styles.dropdownValueText} numberOfLines={1}>
                {getSessionStatusDisplayLabel(props.mode)}
            </Text>
            <Ionicons
                name={props.expanded ? 'chevron-up' : 'chevron-down'}
                size={theme.orbit.size.icon}
                color={theme.orbit.colors.inkFaint}
            />
        </View>
    );
}

function StatusDisplayOption(props: {
    mode: SessionStatusBarDisplay;
    selected: boolean;
    onPress: () => void;
}) {
    const { theme } = useUnistyles();
    const styles = stylesheet;

    return (
        <Pressable
            onPress={props.onPress}
            style={({ pressed }) => [
                styles.statusPlacementOption,
                props.selected && styles.statusPlacementOptionSelected,
                pressed && styles.statusPlacementOptionPressed,
            ]}
        >
            <Ionicons
                name={getSessionStatusDisplayIcon(props.mode)}
                size={theme.orbit.size.icon}
                color={props.selected ? theme.orbit.colors.core : theme.orbit.colors.inkSoft}
            />
            <Text style={styles.statusPlacementOptionText} numberOfLines={1}>
                {getSessionStatusDisplayLabel(props.mode)}
            </Text>
            {props.selected ? (
                <Ionicons name="checkmark-circle" size={theme.orbit.size.icon} color={theme.orbit.colors.core} />
            ) : (
                <View style={styles.bubbleColorOptionCheckPlaceholder} />
            )}
        </Pressable>
    );
}

function BubbleColorOption(props: {
    color: UserMessageBubbleColor;
    selected: boolean;
    onPress: () => void;
}) {
    const { theme } = useUnistyles();
    const styles = stylesheet;

    return (
        <Pressable
            onPress={props.onPress}
            style={({ pressed }) => [
                styles.bubbleColorOption,
                props.selected && styles.bubbleColorOptionSelected,
                pressed && styles.bubbleColorOptionPressed,
            ]}
        >
            <BubbleColorPreview color={props.color} />
            <Text style={styles.bubbleColorOptionText} numberOfLines={1}>
                {getUserMessageBubbleColorLabel(props.color)}
            </Text>
            {props.selected ? (
                <Ionicons name="checkmark-circle" size={theme.orbit.size.icon} color={theme.orbit.colors.core} />
            ) : (
                <View style={styles.bubbleColorOptionCheckPlaceholder} />
            )}
        </Pressable>
    );
}

export default function AppearanceSettingsScreen() {
    const { theme } = useUnistyles();
    const router = useRouter();
    const [viewInline, setViewInline] = useSettingMutable('viewInline');
    const [expandTodos, setExpandTodos] = useSettingMutable('expandTodos');
    const [showLineNumbers, setShowLineNumbers] = useSettingMutable('showLineNumbers');
    const [showLineNumbersInToolViews, setShowLineNumbersInToolViews] = useSettingMutable('showLineNumbersInToolViews');
    const [wrapLinesInDiffs, setWrapLinesInDiffs] = useSettingMutable('wrapLinesInDiffs');
    const [diffStyle, setDiffStyle] = useSettingMutable('diffStyle');
    const [alwaysShowContextSize, setAlwaysShowContextSize] = useSettingMutable('alwaysShowContextSize');
    const [avatarStyle, setAvatarStyle] = useSettingMutable('avatarStyle');
    const [showFlavorIcons, setShowFlavorIcons] = useSettingMutable('showFlavorIcons');
    const [userMessageBubbleColor, setUserMessageBubbleColor] = useSettingMutable('userMessageBubbleColor');
    const [sessionStatusBarDisplay, setSessionStatusBarDisplay] = useSettingMutable('sessionStatusBarDisplay');
    const [usageLimitShowRemaining, setUsageLimitShowRemaining] = useSettingMutable('usageLimitShowRemaining');
    const [preferredLanguage] = useSettingMutable('preferredLanguage');
    const [statusPlacementDropdownOpen, setStatusPlacementDropdownOpen] = React.useState(false);
    const [bubbleColorDropdownOpen, setBubbleColorDropdownOpen] = React.useState(false);
    
    // Ensure we have a valid style for display, defaulting to gradient for unknown values
    const displayStyle: KnownAvatarStyle = isKnownAvatarStyle(avatarStyle) ? avatarStyle : 'gradient';
    const displayBubbleColor = normalizeUserMessageBubbleColor(userMessageBubbleColor);
    const displayBubblePalette = resolveUserMessageBubbleColor(displayBubbleColor, theme.dark);
    const displayBubbleColorLabel = getUserMessageBubbleColorLabel(displayBubbleColor);
    const applySessionStatusDisplay = React.useCallback((mode: SessionStatusBarDisplay) => {
        setSessionStatusBarDisplay(mode);
        setStatusPlacementDropdownOpen(false);
    }, [setSessionStatusBarDisplay]);
    
    // Language display
    const getLanguageDisplayText = () => {
        if (preferredLanguage === null) {
            const deviceLocale = Localization.getLocales()?.[0]?.languageTag ?? 'en-US';
            const deviceLanguage = deviceLocale.split('-')[0].toLowerCase();
            const detectedLanguageName = deviceLanguage in SUPPORTED_LANGUAGES ? 
                                        getLanguageNativeName(deviceLanguage as keyof typeof SUPPORTED_LANGUAGES) : 
                                        getLanguageNativeName('en');
            return `${t('settingsLanguage.automatic')} (${detectedLanguageName})`;
        } else if (preferredLanguage && preferredLanguage in SUPPORTED_LANGUAGES) {
            return getLanguageNativeName(preferredLanguage as keyof typeof SUPPORTED_LANGUAGES);
        }
        return t('settingsLanguage.automatic');
    };
    return (
        <ItemList style={{ paddingTop: 0 }}>

            <ThemeAppearance />

            {/* Language Settings */}
            <ItemGroup title={t('settingsLanguage.title')} footer={t('settingsLanguage.description')}>
                <Item
                    title={t('settingsLanguage.currentLanguage')}
                    icon={<Ionicons name="language-outline" />}
                    detail={getLanguageDisplayText()}
                    onPress={() => router.push('/settings/language')}
                />
            </ItemGroup>

            <ItemGroup title={t('settingsAppearance.chat')} footer={t('settingsAppearance.chatDescription')}>
                <Item
                    title={t('settingsAppearance.sessionStatusBar')}
                    subtitle={t('settingsAppearance.sessionStatusBarDescription')}
                    icon={<Ionicons name="stats-chart-outline" />}
                    rightElement={
                        <StatusDisplayDropdownValue
                            mode={sessionStatusBarDisplay}
                            expanded={statusPlacementDropdownOpen}
                        />
                    }
                    onPress={() => {
                        setBubbleColorDropdownOpen(false);
                        setStatusPlacementDropdownOpen((open) => !open);
                    }}
                    showDivider={statusPlacementDropdownOpen}
                />
                {statusPlacementDropdownOpen && (
                    <AnimatedCollapsible style={stylesheet.statusPlacementDropdown}>
                        {SESSION_STATUS_BAR_DISPLAY_MODES.map((mode) => (
                            <StatusDisplayOption
                                key={mode}
                                mode={mode}
                                selected={mode === sessionStatusBarDisplay}
                                onPress={() => applySessionStatusDisplay(mode)}
                            />
                        ))}
                    </AnimatedCollapsible>
                )}
                <Item
                    title={t('settingsAppearance.usageLimitShowRemaining')}
                    subtitle={t('settingsAppearance.usageLimitShowRemainingDescription')}
                    icon={<Ionicons name="speedometer-outline" />}
                    rightElement={
                        <Switch
                            value={usageLimitShowRemaining}
                            onValueChange={setUsageLimitShowRemaining}
                        />
                    }
                />
                <Item
                    title={t('settingsAppearance.userMessageBubbleColor')}
                    subtitle={t('settingsAppearance.userMessageBubbleColorDescription')}
                    icon={<Ionicons name="chatbubble-ellipses-outline" />}
                    rightElement={
                        <BubbleColorDropdownValue
                            color={displayBubbleColor}
                            label={displayBubbleColorLabel}
                            expanded={bubbleColorDropdownOpen}
                        />
                    }
                    onPress={() => {
                        setStatusPlacementDropdownOpen(false);
                        setBubbleColorDropdownOpen((open) => !open);
                    }}
                    showDivider={bubbleColorDropdownOpen}
                />
                {bubbleColorDropdownOpen && (
                    <AnimatedCollapsible style={stylesheet.bubbleColorDropdown}>
                        {USER_MESSAGE_BUBBLE_COLORS.map((color) => (
                            <BubbleColorOption
                                key={color}
                                color={color}
                                selected={color === displayBubbleColor}
                                onPress={() => {
                                    setUserMessageBubbleColor(color);
                                    setBubbleColorDropdownOpen(false);
                                }}
                            />
                        ))}
                    </AnimatedCollapsible>
                )}
            </ItemGroup>

            {/* Text Settings */}

            {/* Display Settings */}
            <ItemGroup title={t('settingsAppearance.display')} footer={t('settingsAppearance.displayDescription')}>
                <Item
                    title={t('settingsAppearance.inlineToolCalls')}
                    subtitle={t('settingsAppearance.inlineToolCallsDescription')}
                    icon={<Ionicons name="code-slash-outline" />}
                    rightElement={
                        <Switch
                            value={viewInline}
                            onValueChange={setViewInline}
                        />
                    }
                />
                <Item
                    title={t('settingsAppearance.expandTodoLists')}
                    subtitle={t('settingsAppearance.expandTodoListsDescription')}
                    icon={<Ionicons name="checkmark-done-outline" />}
                    rightElement={
                        <Switch
                            value={expandTodos}
                            onValueChange={setExpandTodos}
                        />
                    }
                />
                <Item
                    title={t('settingsAppearance.showLineNumbersInDiffs')}
                    subtitle={t('settingsAppearance.showLineNumbersInDiffsDescription')}
                    icon={<Ionicons name="list-outline" />}
                    rightElement={
                        <Switch
                            value={showLineNumbers}
                            onValueChange={setShowLineNumbers}
                        />
                    }
                />
                <Item
                    title={t('settingsAppearance.showLineNumbersInToolViews')}
                    subtitle={t('settingsAppearance.showLineNumbersInToolViewsDescription')}
                    icon={<Ionicons name="code-working-outline" />}
                    rightElement={
                        <Switch
                            value={showLineNumbersInToolViews}
                            onValueChange={setShowLineNumbersInToolViews}
                        />
                    }
                />
                <Item
                    title={t('settingsAppearance.wrapLinesInDiffs')}
                    subtitle={t('settingsAppearance.wrapLinesInDiffsDescription')}
                    icon={<Ionicons name="return-down-forward-outline" />}
                    rightElement={
                        <Switch
                            value={wrapLinesInDiffs}
                            onValueChange={setWrapLinesInDiffs}
                        />
                    }
                />
                <Item
                    title={t('settingsAppearance.diffStyle')}
                    subtitle={t('settingsAppearance.diffStyleDescription')}
                    icon={<Ionicons name="git-compare-outline" />}
                    detail={diffStyle === 'split' ? t('settingsAppearance.diffStyleOptions.split') : t('settingsAppearance.diffStyleOptions.unified')}
                    onPress={() => setDiffStyle(diffStyle === 'unified' ? 'split' : 'unified')}
                />
                <Item
                    title={t('settingsAppearance.alwaysShowContextSize')}
                    subtitle={t('settingsAppearance.alwaysShowContextSizeDescription')}
                    icon={<Ionicons name="analytics-outline" />}
                    rightElement={
                        <Switch
                            value={alwaysShowContextSize}
                            onValueChange={setAlwaysShowContextSize}
                        />
                    }
                />
                <Item
                    title={t('settingsAppearance.avatarStyle')}
                    subtitle={t('settingsAppearance.avatarStyleDescription')}
                    icon={<Ionicons name="person-circle-outline" />}
                    detail={displayStyle === 'pixelated' ? t('settingsAppearance.avatarOptions.pixelated') : displayStyle === 'brutalist' ? t('settingsAppearance.avatarOptions.brutalist') : t('settingsAppearance.avatarOptions.gradient')}
                    onPress={() => {
                        const currentIndex = displayStyle === 'pixelated' ? 0 : displayStyle === 'gradient' ? 1 : 2;
                        const nextIndex = (currentIndex + 1) % 3;
                        const nextStyle = nextIndex === 0 ? 'pixelated' : nextIndex === 1 ? 'gradient' : 'brutalist';
                        setAvatarStyle(nextStyle);
                    }}
                />
                <Item
                    title={t('settingsAppearance.showFlavorIcons')}
                    subtitle={t('settingsAppearance.showFlavorIconsDescription')}
                    icon={<Ionicons name="apps-outline" />}
                    rightElement={
                        <Switch
                            value={showFlavorIcons}
                            onValueChange={setShowFlavorIcons}
                        />
                    }
                />
            </ItemGroup>

            {/* Colors */}
        </ItemList>
    );
}

const stylesheet = StyleSheet.create((theme) => ({
    dropdownValue: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.orbit.space[2],
        maxWidth: 184,
    },
    dropdownValueText: {
        color: theme.orbit.colors.inkSoft,
        fontSize: theme.orbit.type.body.size,
        flexShrink: 1,
    },
    bubbleColorDropdown: {
        paddingVertical: theme.orbit.space[1],
    },
    statusPlacementDropdown: {
        paddingVertical: theme.orbit.space[1],
    },
    statusPlacementOption: {
        minHeight: theme.orbit.size.rowPhone,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.orbit.space[3],
        paddingHorizontal: theme.orbit.space[4],
    },
    statusPlacementOptionSelected: {
        backgroundColor: theme.orbit.colors.raisedHigh,
    },
    statusPlacementOptionPressed: {
        backgroundColor: theme.orbit.colors.raised,
    },
    statusPlacementOptionText: {
        color: theme.orbit.colors.ink,
        fontSize: theme.orbit.type.body.size,
        flex: 1,
    },
    bubbleColorOption: {
        minHeight: theme.orbit.size.rowPhone,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.orbit.space[3],
        paddingHorizontal: theme.orbit.space[4],
    },
    bubbleColorOptionSelected: {
        backgroundColor: theme.orbit.colors.raisedHigh,
    },
    bubbleColorOptionPressed: {
        backgroundColor: theme.orbit.colors.raised,
    },
    bubbleColorOptionText: {
        color: theme.orbit.colors.ink,
        fontSize: theme.orbit.type.body.size,
        flex: 1,
    },
    bubbleColorOptionCheckPlaceholder: {
        width: theme.orbit.size.icon,
        height: theme.orbit.size.icon,
    },
    bubblePreview: {
        width: 46,
        height: 28,
        borderRadius: 14,
        borderWidth: 1,
        alignItems: 'flex-end',
        justifyContent: 'center',
        gap: 4,
        paddingHorizontal: 9,
        overflow: 'hidden',
    },
    bubblePreviewLine: {
        height: 3,
        borderRadius: 999,
    },
}));
