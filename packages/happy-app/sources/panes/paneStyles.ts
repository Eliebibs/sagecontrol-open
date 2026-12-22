import { StyleSheet } from 'react-native-unistyles';

export const paneStyles = StyleSheet.create((theme) => ({
    node: { flex: 1, minWidth: 0, minHeight: 0 },
    workspaceRoot: {
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        overflow: 'hidden',
        backgroundColor: theme.orbit.colors.space,
    },
    paneArea: { flex: 1 },
    leafBare: { flex: 1, minWidth: 0, minHeight: 0 },
    leaf: {
        flex: 1,
        minWidth: 0,
        minHeight: 0,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: 'transparent',
        backgroundColor: theme.orbit.colors.space,
    },
    leafFocused: { borderColor: theme.orbit.colors.core },
    dividerHit: {
        justifyContent: 'center',
        alignItems: 'center',
        zIndex: 1500,
    },
    dividerLine: { backgroundColor: theme.orbit.colors.hairline },
    dividerLineActive: { backgroundColor: theme.orbit.colors.core },

    paneRow: {
        height: 28,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.orbit.space[2],
        paddingLeft: theme.orbit.space[3],
        paddingRight: theme.orbit.space[1],
        borderBottomWidth: 1,
        borderBottomColor: theme.orbit.colors.hairline,
        backgroundColor: theme.orbit.colors.space,
    },
    paneRowName: { flex: 1, minWidth: 0 },
    paneRowActions: { flexDirection: 'row', alignItems: 'center', gap: 0 },
    browserPaneChrome: { flexDirection: 'row', alignItems: 'center', flexShrink: 0, gap: theme.orbit.space[1] },

    dropOverlay: {
        position: 'absolute',
        borderWidth: 1,
        borderRadius: theme.orbit.radius.card,
        zIndex: 30,
    },
    highlightRing: {
        ...StyleSheet.absoluteFillObject,
        borderWidth: 1,
        borderColor: theme.orbit.colors.core,
        zIndex: 1800,
    },
    attentionRing: {
        ...StyleSheet.absoluteFillObject,
        borderWidth: 1,
        zIndex: 1800,
    },

    placeholder: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        gap: theme.orbit.space[3],
        padding: theme.orbit.space[5],
    },
    placeholderCard: {
        width: '100%',
        maxWidth: 420,
        gap: theme.orbit.space[3],
        padding: theme.orbit.space[4],
    },
    placeholderActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: theme.orbit.space[2] },
}));
