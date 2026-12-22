import { Platform } from 'react-native';
import { StyleSheet } from 'react-native-unistyles';
import { Typography } from '@/constants/Typography';

export const markdownStyles = StyleSheet.create((theme) => ({

    text: {
        ...Typography.default(),
        fontSize: theme.typography.size.body,
        lineHeight: theme.typography.lineHeight.title3,
        marginTop: theme.spacing.sm,
        marginBottom: theme.spacing.md,
        color: theme.colors.text,
        fontWeight: theme.typography.weight.regular,
        letterSpacing: theme.typography.tracking.body,
    },

    italic: {
        fontStyle: 'italic',
    },
    bold: {
        ...Typography.default('semiBold'),
        fontWeight: theme.typography.weight.bold,
    },
    semibold: {
        ...Typography.default('semiBold'),
        fontWeight: theme.typography.weight.semibold,
    },
    code: {
        ...Typography.mono(),
        fontSize: theme.typography.size.callout,
        lineHeight: theme.typography.lineHeight.title3,
        color: theme.colors.text,
    },
    codeCopied: {
        color: theme.colors.accent,
    },
    link: {
        ...Typography.default(),
        color: theme.colors.textLink,
        fontWeight: theme.typography.weight.regular,
        textDecorationLine: 'underline',
        cursor: 'pointer',
    },

    header: {
        ...Typography.default('semiBold'),
        color: theme.colors.text,
        letterSpacing: theme.typography.tracking.title3,
    },
    header1: {
        fontSize: theme.typography.size.title2,
        lineHeight: theme.typography.lineHeight.title2,
        fontWeight: theme.typography.weight.semibold,
        marginTop: theme.spacing.xl,
        marginBottom: theme.spacing.sm,
    },
    header2: {
        fontSize: theme.typography.size.title3,
        lineHeight: theme.typography.lineHeight.title3,
        fontWeight: theme.typography.weight.semibold,
        marginTop: theme.spacing.lg,
        marginBottom: theme.spacing.sm,
    },
    header3: {
        fontSize: theme.typography.size.callout,
        lineHeight: theme.typography.lineHeight.title2,
        fontWeight: theme.typography.weight.semibold,
        marginTop: theme.spacing.lg,
        marginBottom: theme.spacing.sm,
    },
    header4: {
        fontSize: theme.typography.size.callout,
        lineHeight: theme.typography.lineHeight.title3,
        fontWeight: theme.typography.weight.semibold,
        marginTop: theme.spacing.sm,
        marginBottom: theme.spacing.sm,
    },
    header5: {
        fontSize: theme.typography.size.callout,
        lineHeight: theme.typography.lineHeight.title3,
        fontWeight: theme.typography.weight.semibold
    },
    header6: {
        fontSize: theme.typography.size.callout,
        lineHeight: theme.typography.lineHeight.title3,
        fontWeight: theme.typography.weight.semibold
    },

    list: {
        ...Typography.default(),
        color: theme.colors.text,
        marginTop: 0,
        marginBottom: 0,
    },

    first: {
    },
    last: {
    },

    codeBlock: {
        backgroundColor: theme.colors.surfaceHighest,
        borderRadius: theme.radius.md,
        marginVertical: theme.spacing.sm,
        position: 'relative',
        zIndex: 1,
        width: '100%',
    },
    copyButtonWrapper: {
        position: 'absolute',
        top: theme.spacing.sm,
        right: theme.spacing.sm,
        opacity: 0,
        zIndex: 10,
        elevation: 10,
        pointerEvents: 'none',
    },
    copyButtonWrapperVisible: {
        opacity: 1,
        pointerEvents: 'auto',
    },
    codeLanguage: {
        ...Typography.mono(),
        color: theme.colors.textSecondary,
        fontSize: theme.typography.size.footnote,
        marginTop: theme.spacing.sm,
        paddingHorizontal: theme.spacing.lg,
        marginBottom: 0,
    },
    codeText: {
        ...Typography.mono(),
        color: theme.colors.text,
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.body,
    },
    horizontalRule: {
        height: 1,
        backgroundColor: theme.colors.divider,
        marginTop: theme.spacing.sm,
        marginBottom: theme.spacing.sm,
    },
    imageBlock: {
        width: '100%',
        maxWidth: 520,
        marginVertical: theme.spacing.sm,
        alignSelf: 'flex-start',
        gap: theme.spacing.sm,
    },
    image: {
        width: '100%',
        minHeight: 160,
        height: 240,
        borderRadius: theme.radius.xl,
        backgroundColor: theme.colors.surfaceHighest,
    },
    imageCaption: {
        ...Typography.default(),
        fontSize: theme.typography.size.small,
        lineHeight: theme.typography.lineHeight.body,
        color: theme.colors.textSecondary,
    },
    copyButtonContainer: {
        position: 'absolute',
        top: theme.spacing.sm,
        right: theme.spacing.sm,
        zIndex: 10,
        elevation: 10,
        opacity: 1,
    },
    copyButtonContainerHidden: {
        opacity: 0,
    },
    copyButton: {
        backgroundColor: theme.colors.surfaceHighest,
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: theme.spacing.xs,
        borderRadius: theme.radius.sm,
        borderWidth: 1,
        borderColor: theme.colors.divider,
        cursor: 'pointer',
    },
    copyButtonHidden: {
        display: 'none',
    },
    copyButtonCopied: {
        backgroundColor: theme.colors.success,
        borderColor: theme.colors.success,
        opacity: 1,
    },
    copyButtonText: {
        ...Typography.default(),
        color: theme.colors.text,
        fontSize: theme.typography.size.footnote,
        lineHeight: theme.typography.lineHeight.footnote,
    },

    optionsContainer: {
        flexDirection: 'column',
        gap: theme.spacing.sm,
        marginVertical: theme.spacing.sm,
    },
    optionPressable: {
        borderRadius: Platform.select({ web: theme.radius.md, default: theme.radius.xxl }),
    },
    optionItem: {
        backgroundColor: Platform.select({ web: theme.colors.surfaceHighest, default: theme.colors.surface }),
        borderRadius: Platform.select({ web: theme.radius.md, default: theme.radius.xxl }),
        paddingHorizontal: theme.spacing.lg,
        paddingVertical: theme.spacing.md,
        borderWidth: Platform.select({ web: 1, default: StyleSheet.hairlineWidth }),
        borderColor: theme.colors.divider,
        overflow: 'hidden',
    },
    optionItemHovered: {
        borderColor: theme.colors.accentBorder,
    },
    optionItemPressed: {
        backgroundColor: Platform.select({ web: theme.colors.surfaceHigh, default: theme.colors.surfacePressed }),
        transform: [{ scale: 0.97 }],
    },
    optionItemChosen: {
        backgroundColor: theme.colors.accentMuted,
        borderColor: theme.colors.accent,
    },
    optionItemRetired: {
        opacity: 0.4,
    },
    optionRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
    },
    optionTextChosen: {
        ...Typography.default('semiBold'),
        fontWeight: theme.typography.weight.semibold,
    },
    optionText: {
        ...Typography.default(),
        fontSize: theme.typography.size.callout,
        lineHeight: theme.typography.lineHeight.title3,
        color: theme.colors.text,
        flexShrink: 1,
    },

    tableContainer: {
        marginVertical: theme.spacing.sm,
        borderWidth: 1,
        borderColor: theme.colors.divider,
        borderRadius: theme.radius.md,
        overflow: 'hidden',
        maxWidth: '100%',
        alignSelf: 'flex-start',
    },
    tableRow: {
        flexDirection: 'row',
        alignItems: 'stretch',
    },
    tableRowBorderBottom: {
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.divider,
    },
    tableHeaderRow: {
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.divider,
    },
    tableCell: {
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.sm,
        overflow: 'hidden',
    },
    tableCellBorderRight: {
        borderRightWidth: 1,
        borderRightColor: theme.colors.divider,
    },
    tableHeaderCell: {
        backgroundColor: theme.colors.surfaceHigh,
    },
    tableHeaderText: {
        ...Typography.default('semiBold'),
        color: theme.colors.text,
        fontSize: theme.typography.size.callout,
        lineHeight: theme.typography.lineHeight.title3,
    },
    tableCellText: {
        ...Typography.default(),
        color: theme.colors.text,
        fontSize: theme.typography.size.callout,
        lineHeight: theme.typography.lineHeight.title3,
    },

    ...(Platform.OS === 'web' ? {
        _____web_global_styles: {}
    } : {}),
}));
