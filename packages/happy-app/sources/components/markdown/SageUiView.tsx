import * as React from 'react';
import { Platform, Pressable, View, type StyleProp, type TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { StyleSheet, useUnistyles } from 'react-native-unistyles';

import { BarChart, LineChart, MetricTiles, PieChart } from '@/orbit/charts';
import { Text } from '../StyledText';
import { t } from '@/text';
import { useCopied } from '@/utils/copyText';
import { openExternalUrl } from '@/utils/openExternalUrl';
import { splitCopyTokens } from './copyTokens';
import type { SageUiBlock } from './sageUiBlock';

export function SageUiView({ block }: { block: SageUiBlock }) {
    const { theme } = useUnistyles();

    switch (block.kind) {
        case 'chart':
            if (block.type === 'pie') return <PieChart block={block} />;
            if (block.type === 'line' || block.type === 'area') return <LineChart block={block} />;
            return <BarChart block={block} />;

        case 'metric':
            return <MetricTiles items={block.items} />;

        case 'card':
            return (
                <View style={[styles.card, styles[`accent_${block.accent ?? 'default'}`]]}>
                    <CopyableText text={block.title} style={styles.cardTitle} />
                    {block.body ? <CopyableText text={block.body} style={styles.cardBody} /> : null}
                </View>
            );

        case 'checklist':
            return (
                <View style={styles.card}>
                    {block.title ? <CopyableText text={block.title} style={styles.cardTitle} /> : null}
                    {block.items.map((item, index) => (
                        <View key={`${item.label}-${index}`} style={styles.checkRow}>
                            <Text style={styles.checkMark}>{item.done ? '☑' : '☐'}</Text>
                            <CopyableText text={item.label} style={[styles.checkLabel, item.done && styles.checkLabelDone]} />
                        </View>
                    ))}
                </View>
            );

        case 'stat':
            return (
                <View style={styles.statGrid}>
                    {block.items.map((item, index) => (
                        <View key={`${item.label}-${index}`} style={styles.statCell}>
                            <Text style={styles.statLabel} numberOfLines={1}>{item.label}</Text>
                            <CopyableText text={item.value} style={styles.statValue} numberOfLines={1} />
                        </View>
                    ))}
                </View>
            );

        case 'link':
            return <LinkCard url={block.url} title={block.title} subtitle={block.subtitle} />;

        case 'copy':
            return <CopyBlock text={block.text} label={block.label} />;

        case 'image':
            return (
                <Image
                    source={{ uri: block.url }}
                    style={styles.image}
                    contentFit="contain"
                    accessibilityLabel={block.alt}
                    transition={theme.motion.duration.fast}
                />
            );
    }
}

function CopyableText({ text, style, numberOfLines }: { text: string; style: StyleProp<TextStyle>; numberOfLines?: number }) {
    const pieces = React.useMemo(() => splitCopyTokens(text), [text]);
    return (
        <Text selectable={Platform.OS === 'web'} style={style} numberOfLines={numberOfLines}>
            {pieces.map((piece, index) => (piece.copy ? <CopyToken key={index} text={piece.text} /> : piece.text))}
        </Text>
    );
}

function CopyToken({ text }: { text: string }) {
    const { copied, copy } = useCopied();
    return (
        <Text
            onPress={() => copy(text)}
            selectable={Platform.OS === 'web'}
            accessibilityRole="button"
            accessibilityLabel={`${t('common.copy')} ${text}`}
            style={[styles.copyToken, copied && styles.copyTokenCopied]}
            {...(Platform.OS === 'web' ? ({ title: t('common.copy') } as object) : null)}
        >
            {text}
            {copied ? <Text selectable={false}> ✓</Text> : null}
        </Text>
    );
}

function LinkCard({ url, title, subtitle }: { url: string; title: string; subtitle?: string }) {
    const { theme } = useUnistyles();
    return (
        <Pressable
            onPress={() => { void openExternalUrl(url).catch((error) => console.warn('[link] open failed', error)); }}
            accessibilityRole="link"
            accessibilityLabel={title}
            style={(state) => [
                styles.card, styles.actionRow,
                (state as { hovered?: boolean }).hovered && styles.cardHovered,
                state.pressed && styles.cardPressed,
            ]}
        >
            <View style={styles.actionBody}>
                <Text style={styles.linkTitle}>{title}</Text>
                {subtitle ? <Text style={styles.cardBody}>{subtitle}</Text> : null}
                <Text style={styles.linkUrl} numberOfLines={1}>{url}</Text>
            </View>
            <Ionicons name="open-outline" size={theme.typography.size.title3} color={theme.colors.textLink} />
        </Pressable>
    );
}

function CopyBlock({ text, label }: { text: string; label?: string }) {
    const { theme } = useUnistyles();
    const { copied, copy } = useCopied();
    const prose = text.includes('\n') && !/^\s*[$#>]|[{};]\s*$/m.test(text);
    return (
        <Pressable
            onPress={() => copy(text)}
            accessibilityRole="button"
            accessibilityLabel={`${t('common.copy')}${label ? ` ${label}` : ''}`}
            style={(state) => [
                styles.card, styles.copyCard,
                (state as { hovered?: boolean }).hovered && styles.cardHovered,
                state.pressed && styles.cardPressed,
                copied && styles.cardCopied,
            ]}
        >
            <View style={styles.copyHead}>
                <Text style={styles.copyLabel} numberOfLines={1}>{label ?? ''}</Text>
                <View style={[styles.copyPill, copied && styles.copyPillCopied]}>
                    <Ionicons
                        name={copied ? 'checkmark' : 'copy-outline'}
                        size={theme.typography.size.callout}
                        color={copied ? theme.colors.accent : theme.colors.textSecondary}
                    />
                    <Text style={[styles.copyPillText, copied && styles.copyPillTextCopied]}>
                        {copied ? t('common.copied') : t('common.copy')}
                    </Text>
                </View>
            </View>
            <Text selectable={Platform.OS === 'web'} style={[styles.copyText, prose && styles.copyTextProse]}>{text}</Text>
        </Pressable>
    );
}

const styles = StyleSheet.create((theme) => ({
    actionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.md,
        cursor: 'pointer',
    },
    actionBody: {
        flex: 1,
        minWidth: 0,
        gap: theme.spacing.xs,
    },
    cardHovered: {
        borderColor: theme.colors.accentBorder,
    },
    cardCopied: {
        borderColor: theme.colors.accent,
    },
    copyToken: {
        fontFamily: theme.typography.family.mono,
        color: theme.colors.text,
        textDecorationLine: 'underline',
        textDecorationStyle: 'dotted',
        textDecorationColor: theme.colors.textSecondary,
        cursor: 'pointer',
    },
    copyTokenCopied: {
        color: theme.colors.accent,
        textDecorationColor: theme.colors.accent,
    },
    copyCard: {
        cursor: 'pointer',
        gap: theme.spacing.sm,
    },
    copyHead: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: theme.spacing.md,
    },
    copyTextProse: {
        fontFamily: theme.typography.family.sans,
        fontSize: theme.typography.size.body,
    },
    copyLabel: {
        flex: 1,
        fontSize: theme.typography.size.caption,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.textSecondary,
    },
    copyText: {
        fontSize: theme.typography.size.callout,
        fontFamily: theme.typography.family.mono,
        color: theme.colors.text,
    },
    copyPill: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs,
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: theme.spacing.xs,
        borderRadius: theme.radius.sm,
        backgroundColor: theme.colors.surfaceHighest,
    },
    copyPillCopied: {
        backgroundColor: theme.colors.accentMuted,
    },
    copyPillText: {
        fontSize: theme.typography.size.caption,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.textSecondary,
    },
    copyPillTextCopied: {
        color: theme.colors.accent,
    },
    card: {
        marginVertical: theme.spacing.sm,
        padding: theme.spacing.md,
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surface,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.divider,
        gap: theme.spacing.xs,
    },
    cardPressed: {
        backgroundColor: theme.colors.surfaceSelected,
    },
    accent_default: {},
    accent_success: { borderLeftWidth: 3, borderLeftColor: theme.colors.success },
    accent_warning: { borderLeftWidth: 3, borderLeftColor: theme.colors.warning },
    accent_danger: { borderLeftWidth: 3, borderLeftColor: theme.colors.textDestructive },
    cardTitle: {
        fontSize: theme.typography.size.body,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.text,
    },
    cardBody: {
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.textSecondary,
    },
    barRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs + 2,
    },
    barLabel: {
        width: 92,
        fontSize: theme.typography.size.caption,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.textSecondary,
    },
    barTrack: {
        flex: 1,
        height: 8,
        borderRadius: theme.radius.sm,
        backgroundColor: theme.colors.surfaceHighest,
        overflow: 'hidden',
    },
    barFill: {
        height: '100%',
        borderRadius: theme.radius.sm,
        backgroundColor: theme.colors.textLink,
    },
    barValue: {
        width: 52,
        textAlign: 'right',
        fontSize: theme.typography.size.caption,
        fontFamily: theme.typography.family.mono,
        color: theme.colors.text,
    },
    checkRow: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: theme.spacing.xs + 2,
    },
    checkMark: {
        fontSize: theme.typography.size.small,
        color: theme.colors.textSecondary,
    },
    checkLabel: {
        flex: 1,
        fontSize: theme.typography.size.small,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.text,
    },
    checkLabelDone: {
        color: theme.colors.textSecondary,
        textDecorationLine: 'line-through',
    },
    statGrid: {
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: theme.spacing.xs + 2,
        marginVertical: theme.spacing.sm,
    },
    statCell: {
        minWidth: 120,
        flexGrow: 1,
        padding: theme.spacing.sm + 2,
        borderRadius: theme.radius.md,
        backgroundColor: theme.colors.surface,
        borderWidth: StyleSheet.hairlineWidth,
        borderColor: theme.colors.divider,
        gap: theme.spacing.xs / 2,
    },
    statLabel: {
        fontSize: theme.typography.size.caption,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.textSecondary,
    },
    statValue: {
        fontSize: theme.typography.size.title3,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.text,
    },
    linkTitle: {
        fontSize: theme.typography.size.body,
        fontFamily: theme.typography.family.sans,
        color: theme.colors.textLink,
    },
    linkUrl: {
        fontSize: theme.typography.size.caption,
        fontFamily: theme.typography.family.mono,
        color: theme.colors.textSecondary,
    },
    image: {
        width: '100%',
        height: 220,
        marginVertical: theme.spacing.sm,
        borderRadius: theme.radius.md,
    },
}));
