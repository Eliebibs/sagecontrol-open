import * as React from 'react';
import { Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUnistyles } from 'react-native-unistyles';
import Svg, { Circle } from 'react-native-svg';
import { hapticsLight } from './haptics';
import { t } from '@/text';
import type { EffortLevel, ModelMode, ModeOption } from './modelModeOptions';
import { AnimatedPopup, LocalBlurHalo } from './AnimatedOverlay';
import { MobileGlassSurface } from './MobileGlass';
import {
    clampContextSize,
    formatUsageLimitAge,
    getContextUsageLevel,
    getContextUsagePercentage,
    getUsageLimitChips,
    getUsageLimitDisplayPercentage,
    getUsageLimitRows,
    formatResetTime,
    type UsageLimitsLike,
    type UsageLimitStatus,
} from '@/utils/sessionStatusBar';
import { useSetting } from '@/sync/storage';
import { PressableSurface } from './PressableSurface';
import { sessionStatusBarStyles as stylesheet } from './SessionStatusBar.styles';

const StatusPressable = Platform.OS === 'web' ? PressableSurface : Pressable;

type StatusIconName = React.ComponentProps<typeof Ionicons>['name'];

type SessionStatusBarProps = {
    gitBranch: string | null | undefined;
    agentLabel?: string | null;
    agentOptions?: ModeOption[];
    onAgentChange?: (agent: ModeOption) => void;
    modelLabel: string | null;
    modelMode?: ModelMode | null;
    availableModels?: ModelMode[];
    onModelModeChange?: (mode: ModelMode) => void;
    permissionLabel?: string | null;
    permissionMode?: ModeOption | null;
    availableModes?: ModeOption[];
    onPermissionModeChange?: (mode: ModeOption) => void;
    effortLabel: string | null;
    effortLevel?: EffortLevel | null;
    availableEffortLevels?: EffortLevel[];
    onEffortLevelChange?: (level: EffortLevel) => void;
    contextSize: number | null | undefined;
    contextWindow?: number | null | undefined;
    usageLimits?: UsageLimitsLike;
};

type OpenMenu = 'agent' | 'model' | 'effort' | 'permission' | 'limits' | null;

// Below this window width the two limit chips collapse into one (the window
// closest to its limit). Width-based rather than device-based: a narrow
// desktop window needs the collapse just as much as a phone does.
const LIMIT_CHIP_COLLAPSE_WIDTH = 480;

export function SessionStatusBar(props: SessionStatusBarProps) {
    const styles = stylesheet;
    const { theme } = useUnistyles();
    const [openMenu, setOpenMenu] = React.useState<OpenMenu>(null);
    const wrapperRef = React.useRef<View>(null);
    React.useEffect(() => {
        if (Platform.OS !== 'web' || !openMenu) return;
        const element = wrapperRef.current as unknown as HTMLElement | null;
        const dismissOutside = (event: PointerEvent) => {
            if (element && !element.contains(event.target as Node)) setOpenMenu(null);
        };
        const dismissEscape = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || !element?.contains(event.target as Node)) return;
            event.preventDefault();
            element?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
            setOpenMenu(null);
        };
        document.addEventListener('pointerdown', dismissOutside);
        document.addEventListener('keydown', dismissEscape);
        return () => {
            document.removeEventListener('pointerdown', dismissOutside);
            document.removeEventListener('keydown', dismissEscape);
        };
    }, [openMenu]);
    const availableModels = props.availableModels ?? [];
    const availableEffortLevels = props.availableEffortLevels ?? [];
    const canSelectModel = availableModels.length > 0 && !!props.onModelModeChange;
    const canSelectEffort = availableEffortLevels.length > 0 && !!props.onEffortLevelChange;
    const availableModes = props.availableModes ?? [];
    const canSelectPermission = availableModes.length > 0 && !!props.onPermissionModeChange;
    const permissionKey = props.permissionMode?.key;
    const permissionTint = permissionKey === 'acceptEdits' ? theme.colors.permission.acceptEdits
        : permissionKey === 'bypassPermissions' ? theme.colors.permission.bypass
            : permissionKey === 'plan' ? theme.colors.permission.plan
                : permissionKey === 'read-only' ? theme.colors.permission.readOnly
                    : permissionKey === 'safe-yolo' ? theme.colors.permission.safeYolo
                        : permissionKey === 'yolo' ? theme.colors.permission.yolo
                            : theme.colors.textSecondary;
    // Until the session reports its window there is no honest denominator, so
    // the circle is omitted rather than drawn against a guess — a percentage
    // that later corrects itself upward reads as the context refilling.
    const contextMaxValue = typeof props.contextWindow === 'number' && Number.isFinite(props.contextWindow) && props.contextWindow > 0
        ? Math.trunc(props.contextWindow)
        : null;
    const contextValue = contextMaxValue === null ? 0 : clampContextSize(props.contextSize, contextMaxValue);
    const contextPercentage = contextMaxValue === null ? 0 : getContextUsagePercentage(props.contextSize, contextMaxValue);
    const contextLevel = contextMaxValue === null ? 'normal' : getContextUsageLevel(props.contextSize, contextMaxValue);
    const contextColor = contextLevel === 'critical'
        ? theme.colors.warningCritical
        : contextLevel === 'warning'
            ? theme.colors.warning
            : theme.colors.status.connecting;
    const { width: windowWidth } = useWindowDimensions();
    const showRemaining = useSetting('usageLimitShowRemaining');
    const limitChips = getUsageLimitChips(props.usageLimits, windowWidth < LIMIT_CHIP_COLLAPSE_WIDTH);
    const limitStatusColor = (status: UsageLimitStatus): string | undefined => {
        if (status === 'rejected') return theme.colors.warningCritical;
        if (status === 'allowed_warning') return theme.colors.warning;
        return undefined;
    };

    return (
        <View ref={wrapperRef} style={styles.wrapper}>
            {openMenu === 'agent' && props.agentOptions ? (
                <StatusOptionMenu
                    options={props.agentOptions}
                    selectedKey={props.agentLabel ? props.agentLabel.toLowerCase() : null}
                    onSelect={(agent) => {
                        hapticsLight();
                        props.onAgentChange?.(agent);
                        setOpenMenu(null);
                    }}
                />
            ) : null}
            {openMenu === 'model' ? (
                <StatusOptionMenu
                    options={availableModels}
                    selectedKey={props.modelMode?.key ?? null}
                    onSelect={(model) => {
                        hapticsLight();
                        props.onModelModeChange?.(model);
                        setOpenMenu(null);
                    }}
                />
            ) : null}
            {openMenu === 'effort' ? (
                <StatusOptionMenu
                    options={availableEffortLevels}
                    selectedKey={props.effortLevel?.key ?? null}
                    onSelect={(level) => {
                        hapticsLight();
                        props.onEffortLevelChange?.(level);
                        setOpenMenu(null);
                    }}
                />
            ) : null}
            {openMenu === 'permission' ? (
                <StatusOptionMenu
                    options={availableModes}
                    selectedKey={props.permissionMode?.key ?? null}
                    onSelect={(mode) => {
                        hapticsLight();
                        props.onPermissionModeChange?.(mode);
                        setOpenMenu(null);
                    }}
                />
            ) : null}
            {openMenu === 'limits' ? (
                <UsageLimitMenu usageLimits={props.usageLimits} statusColor={limitStatusColor} showRemaining={showRemaining} />
            ) : null}
            <View style={styles.container}>
                <View style={styles.leftCluster}>
                    {props.gitBranch ? (
                        <StatusChip icon="git-branch-outline" text={props.gitBranch} wide />
                    ) : null}
                </View>
                <View style={styles.rightCluster}>
                    {props.agentLabel ? (
                        <StatusChip
                            icon="cube-outline"
                            text={props.agentLabel}
                            active={openMenu === 'agent'}
                            onPress={props.onAgentChange ? () => setOpenMenu((current) => current === 'agent' ? null : 'agent') : undefined}
                        />
                    ) : null}
                    {props.modelLabel ? (
                        <StatusChip
                            icon="hardware-chip-outline"
                            text={props.modelLabel}
                            active={openMenu === 'model'}
                            onPress={canSelectModel ? () => setOpenMenu((current) => current === 'model' ? null : 'model') : undefined}
                        />
                    ) : null}
                    {props.effortLabel ? (
                        <StatusChip
                            icon="flash-outline"
                            text={props.effortLabel}
                            active={openMenu === 'effort'}
                            onPress={canSelectEffort ? () => setOpenMenu((current) => current === 'effort' ? null : 'effort') : undefined}
                        />
                    ) : null}
                    {props.permissionLabel ? (
                        <StatusChip
                            icon="shield-outline"
                            iconTint={permissionTint}
                            text={props.permissionLabel}
                            active={openMenu === 'permission'}
                            onPress={canSelectPermission ? () => setOpenMenu((current) => current === 'permission' ? null : 'permission') : undefined}
                        />
                    ) : null}
                    {limitChips.map((chip) => (
                        <StatusChip
                            key={chip.id}
                            icon="speedometer-outline"
                            text={`${chip.shortLabel} ${getUsageLimitDisplayPercentage(chip.utilization, showRemaining)}%`}
                            tint={limitStatusColor(chip.status)}
                            active={openMenu === 'limits'}
                            onPress={() => setOpenMenu((current) => current === 'limits' ? null : 'limits')}
                        />
                    ))}
                    {contextMaxValue !== null ? (
                        <ContextUsageCircle
                            value={contextValue}
                            maxValue={contextMaxValue}
                            percentage={contextPercentage}
                            color={contextColor}
                        />
                    ) : null}
                </View>
            </View>
        </View>
    );
}

function StatusOptionMenu<TOption extends ModeOption>(props: {
    options: TOption[];
    selectedKey: string | null;
    onSelect: (option: TOption) => void;
}) {
    const styles = stylesheet;
    const { theme } = useUnistyles();

    const options = (
        <ScrollView style={styles.menuScroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                {props.options.map((option) => {
                    const isSelected = option.key === props.selectedKey;

                    return (
                        <StatusPressable
                            key={option.key}
                            accessibilityRole="radio"
                            accessibilityState={{ selected: isSelected }}
                            onPress={() => props.onSelect(option)}
                            style={({ pressed }) => [
                                styles.menuItem,
                                pressed && styles.menuItemPressed,
                            ]}
                        >
                            <View style={[
                                styles.menuRadio,
                                isSelected && styles.menuRadioSelected,
                            ]}>
                                {isSelected ? (
                                    <View style={styles.menuRadioDot} />
                                ) : null}
                            </View>
                            <View style={styles.menuItemTextColumn}>
                                <Text
                                    style={[
                                        styles.menuItemText,
                                        isSelected && { color: theme.colors.radio.active },
                                    ]}
                                    numberOfLines={1}
                                    ellipsizeMode="tail"
                                >
                                    {option.name}
                                </Text>
                                {!!option.description && (
                                    <Text style={styles.menuItemDescription} numberOfLines={2}>
                                        {option.description}
                                    </Text>
                                )}
                            </View>
                        </StatusPressable>
                    );
                })}
        </ScrollView>
    );

    if (Platform.OS === 'web') {
        return <View style={styles.webMenu}>{options}</View>;
    }

    return (
        <AnimatedPopup style={styles.menu}>
            <LocalBlurHalo borderRadius={18} expansion={12} />
            <MobileGlassSurface enabled nativeEffect intensity={84} glassEffectStyle="regular" style={styles.menuGlass}>
                {options}
            </MobileGlassSurface>
        </AnimatedPopup>
    );
}

function UsageLimitMenu(props: {
    usageLimits: UsageLimitsLike;
    statusColor: (status: UsageLimitStatus) => string | undefined;
    showRemaining: boolean;
}) {
    const styles = stylesheet;
    const { theme } = useUnistyles();
    const rows = getUsageLimitRows(props.usageLimits);
    const knownLabels: Record<string, string> = {
        five_hour: t('components.sessionStatusBar.limitFiveHour'),
        seven_day: t('components.sessionStatusBar.limitSevenDay'),
    };

    return (
        <View style={Platform.OS === 'web' ? styles.webMenu : styles.menu}>
            <View style={styles.limitMenuContent}>
                {rows.map((row) => (
                    <View key={row.id} style={styles.limitRow}>
                        <View
                            style={[
                                styles.limitDot,
                                { backgroundColor: props.statusColor(row.status) ?? theme.colors.status.connecting },
                            ]}
                        />
                        <Text style={styles.limitRowLabel} numberOfLines={1}>
                            {knownLabels[row.id] ?? row.label}
                        </Text>
                        <Text style={styles.limitRowValue}>
                            {row.utilization === null
                                ? '—'
                                : props.showRemaining
                                    // The bare chip percentage is ambiguous once it can mean
                                    // either direction, so the popover spells this one out.
                                    ? t('components.sessionStatusBar.limitRemaining', {
                                        percent: getUsageLimitDisplayPercentage(row.utilization, true),
                                    })
                                    : `${row.utilization}%`}
                        </Text>
                        {row.resetsAt !== null ? (
                            <Text style={styles.limitRowReset} numberOfLines={1}>
                                {t('components.sessionStatusBar.limitResets', { time: formatResetTime(row.resetsAt) })}
                            </Text>
                        ) : null}
                    </View>
                ))}
                {props.usageLimits ? (
                    <Text style={styles.limitFooter}>
                        {t('components.sessionStatusBar.limitAsOf', {
                            age: formatUsageLimitAge(props.usageLimits.capturedAt, Date.now()),
                        })}
                    </Text>
                ) : null}
            </View>
        </View>
    );
}

function ContextUsageCircle(props: {
    value: number;
    maxValue: number;
    percentage: number;
    color: string;
}) {
    const styles = stylesheet;
    const { theme } = useUnistyles();
    const size = 18;
    const strokeWidth = 3;
    const radius = (size - strokeWidth) / 2;
    const circumference = 2 * Math.PI * radius;
    const progress = props.maxValue > 0 ? Math.min(100, Math.max(0, props.percentage)) : 0;
    const dashOffset = circumference * (1 - progress / 100);
    const accessibilityLabel = t('components.sessionStatusBar.contextUsage', {
        used: props.value.toLocaleString(),
        total: props.maxValue.toLocaleString(),
        percent: Math.round(progress),
    });

    return (
        <View style={styles.contextCircle} accessibilityLabel={accessibilityLabel}>
            <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
                <Circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    stroke={theme.colors.divider}
                    strokeWidth={strokeWidth}
                    fill="none"
                />
                <Circle
                    cx={size / 2}
                    cy={size / 2}
                    r={radius}
                    stroke={props.color}
                    strokeWidth={strokeWidth}
                    fill="none"
                    strokeLinecap="round"
                    strokeDasharray={`${circumference} ${circumference}`}
                    strokeDashoffset={dashOffset}
                    transform={`rotate(-90 ${size / 2} ${size / 2})`}
                />
            </Svg>
        </View>
    );
}

function StatusChip(props: {
    icon: StatusIconName;
    text: string;
    onPress?: () => void;
    active?: boolean;
    wide?: boolean;
    /** Overrides the idle color, e.g. warning tint on limit chips. */
    tint?: string;
    iconTint?: string;
}) {
    const styles = stylesheet;
    const { theme } = useUnistyles();
    const tint = props.active ? theme.colors.radio.active : (props.tint ?? theme.colors.textSecondary);
    const content = (
        <>
            <Ionicons name={props.icon} size={Platform.OS === 'web' ? theme.iconSize.small : 13} color={props.active ? tint : (props.iconTint ?? tint)} />
            <Text
                style={[styles.chipText, props.wide && styles.chipTextWide, (props.active || props.tint) && { color: tint }]}
                numberOfLines={1}
                ellipsizeMode="middle"
            >
                {props.text}
            </Text>
            {Platform.OS === 'web' && props.onPress ? (
                <Ionicons name="chevron-down" size={theme.iconSize.small} color={tint} />
            ) : null}
        </>
    );

    if (props.onPress) {
        return (
            <StatusPressable
                style={({ pressed }) => [styles.chip, pressed && styles.chipPressed]}
                accessibilityRole="button"
                accessibilityLabel={props.text}
                accessibilityState={{ expanded: !!props.active }}
                onPress={props.onPress}
                hitSlop={8}
            >
                {content}
            </StatusPressable>
        );
    }

    return (
        <View style={styles.chip}>
            {content}
        </View>
    );
}
