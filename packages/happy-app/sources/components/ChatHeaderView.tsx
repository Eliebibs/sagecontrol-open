import * as React from 'react';
import { Animated, View, Text, Platform, Pressable } from 'react-native';
import Reanimated, { Easing as REasing, FadeIn } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Typography } from '@/constants/Typography';
import { isRunningOnMac } from '@/utils/platform';
import { useHeaderHeight, useIsTablet } from '@/utils/responsive';
import { layout } from '@/components/layout';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';
import { t } from '@/text';
import { MobileGlassSurface } from './MobileGlass';
import { BubblePressable } from './BubblePressable';
import { AgentStatusDot, AgentStatusDotKind } from './AgentStatusDot';
import {
    MOBILE_GLASS_CONTROL_RADIUS,
    MOBILE_GLASS_CONTROL_SIZE,
    MOBILE_GLASS_HEADER_HEIGHT,
} from './navigation/headerMetrics';
import {
    MobileHeaderScrim,
    MOBILE_STRONG_HEADER_SCRIM_RESTING_OPACITY,
    MOBILE_STRONG_HEADER_SCRIM_UNDERLAP_OPACITY,
} from './navigation/MobileHeaderScrim';

interface ChatHeaderViewProps {
    title: string;
    charter?: string | null;
    /** Project folder name (last path segment) */
    folderName?: string;
    statusDotKind?: AgentStatusDotKind;
    /** Optional client/provider/model identity shown below the session title. */
    identityLine?: string;
    /** Extra path segment appended to the title with a separator (used for the file-view overlay). */
    extraPathSegment?: string;
    /** Optional content rendered at the right edge of the header (used by file-view / diff overlays). */
    rightSlot?: React.ReactNode;
    onTitlePress?: () => void;
    onBackPress?: () => void;
    backgroundColor?: string;
    tintColor?: string;
    isConnected?: boolean;
    backdropVisible?: boolean;
}

// The title belongs to the header scrim, not its own glass capsule. Keep a
// dense native blur at rest and let it feather past the controls into content.
export const ChatHeaderView: React.FC<ChatHeaderViewProps> = ({
    title,
    charter,
    folderName,
    statusDotKind,
    identityLine,
    extraPathSegment,
    rightSlot,
    onTitlePress,
    onBackPress,
    isConnected = true,
    backdropVisible = false,
}) => {
    const { theme } = useUnistyles();
    const insets = useSafeAreaInsets();
    const headerHeight = useHeaderHeight();
    const isTablet = useIsTablet();
    const showBackButton = !isTablet && !!onBackPress;
    const hasExtra = !!extraPathSegment;
    const glassEnabled = !isTablet && Platform.OS !== 'web' && !isRunningOnMac();
    const contentHeight = glassEnabled ? Math.max(headerHeight, MOBILE_GLASS_HEADER_HEIGHT) : headerHeight;
    const showFolderSubtitle = !!folderName && folderName !== title;
    const folderNameColor = glassEnabled
        ? theme.dark ? 'rgba(255, 255, 255, 0.78)' : 'rgba(24, 23, 28, 0.72)'
        : theme.colors.textSecondary;
    const backdropOpacity = React.useRef(new Animated.Value(
        backdropVisible ? MOBILE_STRONG_HEADER_SCRIM_UNDERLAP_OPACITY : MOBILE_STRONG_HEADER_SCRIM_RESTING_OPACITY,
    )).current;
    const [backdropMounted, setBackdropMounted] = React.useState(glassEnabled);

    const [charterCardOpen, setCharterCardOpen] = React.useState(false);
    const hoverTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
    const onTitleHoverIn = React.useCallback(() => {
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
        hoverTimer.current = setTimeout(() => setCharterCardOpen(true), 220);
    }, []);
    const onTitleHoverOut = React.useCallback(() => {
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
        hoverTimer.current = null;
        setCharterCardOpen(false);
    }, []);
    React.useEffect(() => () => {
        if (hoverTimer.current) clearTimeout(hoverTimer.current);
    }, []);

    React.useEffect(() => {
        if (!glassEnabled) {
            setBackdropMounted(false);
            return;
        }

        setBackdropMounted(true);
        Animated.timing(backdropOpacity, {
            toValue: backdropVisible ? MOBILE_STRONG_HEADER_SCRIM_UNDERLAP_OPACITY : MOBILE_STRONG_HEADER_SCRIM_RESTING_OPACITY,
            duration: theme.motion.duration.base,
            useNativeDriver: true,
        }).start();
    }, [backdropOpacity, backdropVisible, glassEnabled]);

    if (Platform.OS === 'web') {
        return (
            <View style={[styles.container, styles.webContainer, { paddingTop: insets.top }]}>
                <View style={styles.contentWrapper}>
                    <View style={[styles.webContent, { height: headerHeight }]}>
                        {showBackButton && (
                            <Pressable
                                onPress={onBackPress}
                                hitSlop={15}
                                style={styles.webBackButton}
                                accessibilityRole="button"
                                accessibilityLabel={t('common.back')}
                            >
                                <Ionicons
                                    name="arrow-back"
                                    size={theme.iconSize.xlarge}
                                    color={theme.colors.header.tint}
                                />
                            </Pressable>
                        )}
                        <Pressable
                            style={styles.titleContainer}
                            onPress={onTitlePress}
                            disabled={!onTitlePress}
                            onHoverIn={onTitleHoverIn}
                            onHoverOut={onTitleHoverOut}
                            accessibilityRole={onTitlePress ? 'button' : undefined}
                        >
                            <View style={styles.webTitleRow}>
                                {statusDotKind && statusDotKind !== 'none' ? (
                                    <View style={styles.webStatusDot}>
                                        <AgentStatusDot kind={statusDotKind} labelPrefix="header-status" />
                                    </View>
                                ) : null}
                                <Text
                                    numberOfLines={1}
                                    ellipsizeMode="tail"
                                    style={[styles.webTitle, hasExtra && styles.webTitleWithExtra]}
                                >
                                    {title || folderName}
                                </Text>
                                {folderName && title && title !== folderName && (
                                    <Text numberOfLines={1} style={styles.webBreadcrumb}>
                                        {folderName}
                                    </Text>
                                )}
                                {hasExtra && (
                                    <>
                                        <Text style={styles.webSeparator}>/</Text>
                                        <Text
                                            numberOfLines={1}
                                            ellipsizeMode="middle"
                                            style={styles.webExtraPath}
                                        >
                                            {extraPathSegment}
                                        </Text>
                                    </>
                                )}
                            </View>
                            {identityLine ? (
                                <Text
                                    numberOfLines={1}
                                    ellipsizeMode="tail"
                                    style={[styles.identityLine, { color: theme.colors.textMuted, ...Typography.default() }]}
                                >
                                    {identityLine}
                                </Text>
                            ) : null}
                            {charterCardOpen && (title || charter) ? (
                                <Reanimated.View
                                    entering={FadeIn.duration(theme.motion.duration.base).easing(REasing.bezier(
                                        theme.motion.bezier.entrance[0], theme.motion.bezier.entrance[1],
                                        theme.motion.bezier.entrance[2], theme.motion.bezier.entrance[3],
                                    ))}
                                    style={styles.charterCard}
                                    pointerEvents="none"
                                >
                                    <Text style={styles.charterCardTitle}>
                                        {title || folderName}
                                    </Text>
                                    {charter && charter !== title ? (
                                        <>
                                            <Text style={styles.charterCardLabel}>{t('chatHeader.charter')}</Text>
                                            <Text style={styles.charterCardBody}>
                                                {charter}
                                            </Text>
                                        </>
                                    ) : null}
                                </Reanimated.View>
                            ) : null}
                        </Pressable>
                        {rightSlot ? <View style={styles.webRightSlot}>{rightSlot}</View> : null}
                    </View>
                </View>
            </View>
        );
    }

    const nativeTitle = (
        <BubblePressable
            style={[styles.titleContainer, glassEnabled && styles.mobileTitleContainer]}
            onPress={onTitlePress}
            disabled={!onTitlePress}
            bubbleScale={1.012}
            accessibilityRole={onTitlePress ? 'button' : undefined}
        >
            <Text
                numberOfLines={1}
                ellipsizeMode="tail"
                style={[
                    styles.title,
                    glassEnabled && styles.mobileTitleText,
                    { color: theme.colors.header.tint, ...Typography.default('semiBold') },
                ]}
            >
                {title || folderName}
            </Text>
            {(showFolderSubtitle || hasExtra) && (
                <View style={[styles.subtitleRow, glassEnabled && styles.mobileSubtitleRow]}>
                    {showFolderSubtitle && (
                        <Text
                            numberOfLines={1}
                            ellipsizeMode="tail"
                            style={[styles.folderName, { color: folderNameColor, ...Typography.default() }]}
                        >
                            {folderName}
                        </Text>
                    )}
                    {showFolderSubtitle && hasExtra && (
                        <Text style={[styles.separator, { color: theme.colors.textSecondary, ...Typography.default() }]}>•</Text>
                    )}
                    {hasExtra && (
                        <Text
                            numberOfLines={1}
                            ellipsizeMode="middle"
                            style={[styles.extraPath, { color: theme.colors.textSecondary, ...Typography.mono() }]}
                        >
                            {extraPathSegment}
                        </Text>
                    )}
                </View>
            )}
            {identityLine ? (
                <Text
                    numberOfLines={1}
                    ellipsizeMode="tail"
                    style={[
                        styles.identityLine,
                        glassEnabled && styles.mobileIdentityLine,
                        { color: theme.colors.textSecondary, ...Typography.default() },
                    ]}
                >
                    {identityLine}
                </Text>
            ) : null}
        </BubblePressable>
    );

    return (
        <View
            style={[
                styles.container,
                {
                    paddingTop: insets.top,
                    backgroundColor: glassEnabled ? 'transparent' : theme.colors.header.background,
                },
            ]}
        >
            {glassEnabled && backdropMounted && (
                <Animated.View
                    pointerEvents="none"
                    style={[styles.headerBackdrop, { opacity: backdropOpacity }]}
                >
                    <MobileHeaderScrim variant="strong" />
                </Animated.View>
            )}
            <View style={styles.contentWrapper}>
                <View style={[styles.content, { height: contentHeight }]}>
                    {showBackButton && (
                        <Pressable
                            onPress={onBackPress}
                            hitSlop={10}
                            style={({ pressed }) => [styles.backButton, pressed && styles.controlPressed]}
                            accessibilityRole="button"
                            accessibilityLabel={t('common.back')}
                        >
                            <MobileGlassSurface
                                enabled={glassEnabled}
                                interactive
                                material="static"
                                intensity={76}
                                style={styles.backButtonGlass}
                            >
                                <Ionicons
                                    name={Platform.OS === 'ios' ? 'chevron-back' : 'arrow-back'}
                                    size={24}
                                    color={theme.colors.header.tint}
                                />
                            </MobileGlassSurface>
                        </Pressable>
                    )}
                    {glassEnabled ? (
                        <>
                            <View pointerEvents="none" style={styles.mobileTitleSpacer} />
                            <View pointerEvents="box-none" style={styles.mobileTitleOverlay}>
                                {nativeTitle}
                            </View>
                        </>
                    ) : (
                        <View style={styles.titlePillContainer}>
                            {nativeTitle}
                        </View>
                    )}
                    {rightSlot ? (
                        <MobileGlassSurface
                            enabled={glassEnabled}
                            nativeEffect
                            material="static"
                            intensity={76}
                            style={styles.rightControlGlass}
                        >
                            <View style={styles.rightSlot}>
                                {rightSlot}
                            </View>
                        </MobileGlassSurface>
                    ) : null}
                </View>
            </View>
        </View>
    );
};

const styles = StyleSheet.create((theme) => ({
    container: {
        position: 'relative',
        zIndex: 100,
    },
    headerBackdrop: {
        position: 'absolute',
        top: 0,
        right: 0,
        bottom: -36,
        left: 0,
    },
    contentWrapper: {
        width: '100%',
        alignItems: 'center',
    },
    content: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        paddingHorizontal: theme.spacing.md,
        width: '100%',
        maxWidth: layout.headerMaxWidth,
    },
    webContent: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: theme.spacing.lg,
        width: '100%',
        maxWidth: layout.headerMaxWidth,
    },
    titleContainer: {
        flex: 1,
        justifyContent: 'center',
        alignItems: 'flex-start',
        minWidth: 0,
    },
    titlePillContainer: {
        flex: 1,
        alignSelf: 'stretch',
        minWidth: 0,
    },
    mobileTitleSpacer: {
        flex: 1,
        minWidth: 0,
    },
    mobileTitleOverlay: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        left: MOBILE_GLASS_CONTROL_SIZE + 8,
        right: MOBILE_GLASS_CONTROL_SIZE + 8,
        alignItems: 'center',
        justifyContent: 'center',
    },
    mobileTitleContainer: {
        width: '100%',
        flex: 0,
        alignItems: 'center',
        justifyContent: 'center',
        paddingHorizontal: 8,
    },
    mobileTitleText: {
        textAlign: 'center',
        textShadowColor: theme.dark ? 'rgba(0, 0, 0, 0.30)' : 'rgba(255, 255, 255, 0.30)',
        textShadowOffset: { width: 0, height: 1 },
        textShadowRadius: 2,
    },
    mobileSubtitleRow: {
        justifyContent: 'center',
    },
    mobileIdentityLine: {
        textAlign: 'center',
    },
    webContainer: {
        backgroundColor: theme.colors.header.background,
        borderBottomWidth: StyleSheet.hairlineWidth,
        borderBottomColor: theme.colors.divider,
    },
    webTitleRow: {
        flexDirection: 'row',
        alignItems: 'baseline',
        gap: theme.spacing.sm,
        width: '100%',
    },
    webStatusDot: {
        alignSelf: 'center',
        marginRight: 2,
    },
    identityLine: {
        fontSize: theme.typography.size.caption,
        lineHeight: theme.typography.lineHeight.caption,
        maxWidth: '100%',
    },
    webSeparator: {
        fontSize: theme.typography.size.small,
        color: theme.colors.textMuted,
        flexShrink: 0,
        fontFamily: theme.typography.family.sans,
    },
    webTitle: {
        fontSize: theme.typography.size.title3,
        lineHeight: theme.typography.lineHeight.title3,
        letterSpacing: theme.typography.tracking.title3,
        fontFamily: theme.typography.family.sansSemibold,
        color: theme.colors.header.tint,
        flexShrink: 1,
    },
    webBreadcrumb: {
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.small,
        color: theme.colors.textMuted,
        fontFamily: theme.typography.family.sans,
        flexShrink: 1,
    },
    webTitleWithExtra: {
        flexShrink: 0.5,
    },
    webExtraPath: {
        flex: 1,
        minWidth: 0,
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.mono,
        color: theme.colors.textSecondary,
        flexShrink: 1,
    },
    charterCard: {
        position: 'absolute',
        top: '100%',
        left: 0,
        right: 0,
        maxWidth: 560,
        marginTop: 4,
        padding: theme.spacing.lg,
        gap: theme.spacing.xs,
        borderRadius: theme.radius.xl,
        backgroundColor: theme.colors.surfaceHighest,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.modal.border,
        ...theme.elevation.medium,
        zIndex: 200,
    },
    charterCardTitle: {
        fontSize: theme.typography.size.body,
        lineHeight: theme.typography.lineHeight.body,
        fontFamily: theme.typography.family.sansSemibold,
        color: theme.colors.text,
    },
    charterCardLabel: {
        marginTop: theme.spacing.xs,
        fontSize: theme.typography.size.caption,
        lineHeight: theme.typography.lineHeight.caption,
        fontFamily: theme.typography.family.mono,
        letterSpacing: 0.6,
        textTransform: 'uppercase',
        color: theme.colors.textMuted,
    },
    charterCardBody: {
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.small,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.textSecondary,
    },
    webRightSlot: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        marginLeft: theme.spacing.md,
        flexShrink: 0,
    },
    webBackButton: {
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: theme.spacing.xs,
    },
    subtitleRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        width: '100%',
    },
    folderName: {
        fontSize: 12,
        lineHeight: 16,
        flexShrink: 1,
    },
    separator: {
        fontSize: 12,
        lineHeight: 16,
        flexShrink: 0,
    },
    title: {
        fontSize: 16,
        lineHeight: 20,
        fontWeight: '600',
        width: '100%',
    },
    extraPath: {
        flex: 1,
        minWidth: 0,
        fontSize: 11,
        lineHeight: 16,
        flexShrink: 1,
    },
    rightControlGlass: {
        minWidth: Platform.select({ web: 0, default: MOBILE_GLASS_CONTROL_SIZE }),
        minHeight: Platform.select({ web: 0, default: MOBILE_GLASS_CONTROL_SIZE }),
        borderRadius: MOBILE_GLASS_CONTROL_RADIUS,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        backgroundColor: Platform.select({
            web: 'transparent',
            ios: 'transparent',
            android: theme.colors.glass.backgroundStrong,
            default: 'transparent',
        }),
        borderWidth: Platform.select({ web: 0, default: StyleSheet.hairlineWidth }),
        borderColor: theme.colors.glass.border,
        shadowColor: theme.colors.glass.shadow,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: Platform.select({ web: 0, default: 1 }),
        shadowRadius: 18,
        elevation: Platform.select({ android: 8, default: 0 }),
        zIndex: 1,
    },
    rightSlot: {
        minHeight: Platform.select({ web: 0, default: MOBILE_GLASS_CONTROL_SIZE }),
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingHorizontal: Platform.select({ web: 0, default: 8 }),
        flexShrink: 0,
    },
    backButton: {
        width: Platform.select({ web: 36, default: MOBILE_GLASS_CONTROL_SIZE }),
        height: Platform.select({ web: 36, default: MOBILE_GLASS_CONTROL_SIZE }),
        borderRadius: MOBILE_GLASS_CONTROL_RADIUS,
        zIndex: 1,
    },
    backButtonGlass: {
        width: '100%',
        height: '100%',
        borderRadius: MOBILE_GLASS_CONTROL_RADIUS,
        alignItems: 'center',
        justifyContent: 'center',
        overflow: 'hidden',
        backgroundColor: Platform.select({
            web: 'transparent',
            ios: 'transparent',
            android: theme.colors.glass.backgroundStrong,
            default: 'transparent',
        }),
        borderWidth: Platform.select({ web: 0, default: StyleSheet.hairlineWidth }),
        borderColor: theme.colors.glass.border,
        shadowColor: theme.colors.glass.shadow,
        shadowOffset: { width: 0, height: 8 },
        shadowOpacity: Platform.select({ web: 0, default: 1 }),
        shadowRadius: 18,
        elevation: Platform.select({ android: 8, default: 0 }),
    },
    controlPressed: {
        opacity: 0.68,
        transform: [{ scale: 0.97 }],
    },
}));
