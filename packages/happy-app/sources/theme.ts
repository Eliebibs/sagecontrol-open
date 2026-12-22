import { Platform } from 'react-native';
import {
    orbitThemeDark,
    orbitThemeLight,
    orbitType,
    orbitSpace,
    orbitRadius,
    orbitSize,
    orbitMotion,
    type OrbitColors,
    type OrbitTheme,
} from './orbit/tokens';

const typography = {
    family: {
        sans: orbitType.family.sans,
        sansMedium: orbitType.family.sans,
        sansSemibold: orbitType.family.sans,
        sansItalic: orbitType.family.sans,
        mono: orbitType.family.mono,
        monoSemibold: orbitType.family.mono,
        logo: orbitType.family.sans,
    },
    size: {
        caption: orbitType.micro.size,
        footnote: 12,
        small: orbitType.label.size,
        body: orbitType.body.size,
        callout: orbitType.head.size,
        title3: 20,
        title2: orbitType.title.size,
        title1: 28,
        display: 34,
    },
    lineHeight: {
        caption: orbitType.micro.lineHeight,
        footnote: 16,
        small: orbitType.label.lineHeight,
        body: orbitType.body.lineHeight,
        callout: orbitType.head.lineHeight,
        title3: 26,
        title2: orbitType.title.lineHeight,
        title1: 34,
        display: 40,
    },
    weight: {
        regular: '400',
        medium: '500',
        semibold: '600',
        bold: '600',
    },
    letterSpacing: { tight: -0.2, normal: 0, wide: 0.3 },
    tracking: {
        caption: orbitType.micro.tracking,
        footnote: 0.1,
        small: 0,
        body: 0,
        callout: orbitType.head.tracking,
        title3: -0.3,
        title2: orbitType.title.tracking,
        title1: -0.6,
        display: -0.8,
    },
} as const;

export const motion = {
    duration: {
        instant: 80,
        fast: orbitMotion.duration.tap,
        base: orbitMotion.duration.move,
        slow: orbitMotion.duration.enter,
        slower: 480,
        breath: orbitMotion.duration.breathe,
        workPulse: orbitMotion.duration.breathe,
    },
    easing: {
        standard: orbitMotion.easing.tap,
        entrance: orbitMotion.easing.enter,
        exit: orbitMotion.easing.exit,
        inOut: orbitMotion.easing.move,
    },
    bezier: {
        standard: orbitMotion.bezier.tap,
        entrance: orbitMotion.bezier.enter,
        exit: orbitMotion.bezier.exit,
        inOut: orbitMotion.bezier.move,
    },
    pressScale: orbitMotion.pressScale,
    liftScale: 1.0,
    inflateScale: 1.0,
} as const;

const spacing = {
    xs: orbitSpace[1], sm: orbitSpace[2], md: orbitSpace[3], lg: orbitSpace[4], xl: 20, xxl: orbitSpace[5], xxxl: orbitSpace[6],
} as const;

const radius = {
    sm: 4, md: orbitRadius.chip, lg: orbitRadius.control, xl: orbitRadius.card, xxl: orbitRadius.float, round: orbitRadius.round,
} as const;

const iconSize = { small: 12, medium: orbitSize.iconSmall, large: orbitSize.icon, xlarge: 24 } as const;

const controlPrimitives = { touch: orbitSize.touch, indicator: 6, progress: 2, bridge: 1, sheet: 480 } as const;
const control = {
    iconButton: { sm: 28, md: 32, lg: 36, touch: controlPrimitives.touch },
    scrollToBottom: 40,
} as const;
const browser = {
    controlSize: controlPrimitives.touch,
    statusSize: controlPrimitives.indicator,
    progressHeight: controlPrimitives.progress,
    clipboardBridgeSize: controlPrimitives.bridge,
    loginSheetMaxWidth: controlPrimitives.sheet,
} as const;
const statusDot = { tiny: 6, small: 7, base: orbitSize.glyph } as const;
const sidebarCard = { panelMaxHeight: 320 } as const;
const sidebarRail = { minWidth: orbitSize.fleetWidth, maxWidth: orbitSize.fleetWidth, edgeHandleWidth: 20 } as const;

const sharedScales = {
    workspace: { blur: 24, chatMaxWidth: orbitSize.stageMaxWidth, sceneControlsWidth: 240, sceneControlsInset: 56, backgroundPosition: '50% 50%', focusWidth: 2, focusOffset: 2 },
    browser,
    control,
    typography,
    motion,
    spacing,
    radius,
    iconSize,
    statusDot,
    sidebarCard,
    sidebarRail,
    margins: { xs: 4, sm: 8, md: 12, lg: 16, xl: 20, xxl: 24 },
    borderRadius: { sm: 4, md: 6, lg: 10, xl: 12, xxl: 16 },
} as const;

function legacyColors(c: OrbitColors, dark: boolean) {
    const white = dark ? 'rgba(255,255,255,' : 'rgba(0,0,0,';
    const maskStops = ['rgba(255, 255, 255, 1)', 'rgba(255, 255, 255, 0.94)', 'rgba(255, 255, 255, 0.48)', 'rgba(255, 255, 255, 0)'] as const;
    const maskStopsSubtle = ['rgba(255, 255, 255, 0.72)', 'rgba(255, 255, 255, 0.44)', 'rgba(255, 255, 255, 0.10)', 'rgba(255, 255, 255, 0)'] as const;
    const scrimBase = dark ? '0, 0, 0' : '255, 255, 255';
    const stops = (a: number, b: number, c: number): readonly [string, string, string, string] =>
        [`rgba(${scrimBase}, ${a})`, `rgba(${scrimBase}, ${b})`, `rgba(${scrimBase}, ${c})`, `rgba(${scrimBase}, 0)`];
    return {
        workspace: {
            reading: c.space,
            pane: c.glass,
            paneClear: dark ? 'rgba(14,14,21,0.55)' : 'rgba(255,255,255,0.6)',
            border: c.glassBorder,
            scrim: c.scrim,
        },

        text: c.ink,
        textPrimary: c.ink,
        textSecondary: c.inkSoft,
        textMuted: c.inkSoft,
        textFaint: c.inkFaint,
        textDestructive: c.danger,
        textLink: c.link,
        textOnGlass: c.ink,

        scrim: c.scrim,
        overlayDim: c.scrim,
        overlayHalo: `${white}0.04)`,
        headerScrim: {
            mask: { strong: maskStops, subtle: maskStopsSubtle },
            strong: stops(0.34, 0.22, 0.07),
            subtle: stops(0.68, 0.50, 0.18),
        },

        deleteAction: c.danger,
        warningCritical: c.danger,
        warning: c.needsYou,
        success: c.ready,
        danger: c.danger,

        accent: c.core,
        accentBright: c.coreBright,
        accentPressed: c.corePressed,
        accentMuted: c.coreMuted,
        accentBorder: c.coreGlow,
        onAccent: c.onCore,
        focusRing: c.coreGlow,

        voice: { pulse: c.core, glow: c.coreGlow, agentWave: c.core, userWave: c.ink, idle: c.off },

        surfaceBase: c.space,
        surface: c.panel,
        surfaceRipple: c.raisedHigh,
        surfacePressed: c.raisedHigh,
        surfaceSelected: c.raisedHigh,
        surfacePressedOverlay: `${white}0.06)`,
        surfaceHigh: c.raised,
        surfaceHighest: c.raisedHigh,
        border: c.hairline,
        borderStrong: c.hairlineStrong,
        divider: c.hairline,
        shadow: { color: '#000000', opacity: dark ? 0.5 : 0.12 },

        glass: {
            background: c.glass,
            backgroundStrong: c.glassStrong,
            backgroundSubtle: dark ? 'rgba(18,18,28,0.5)' : 'rgba(255,255,255,0.55)',
            overlay: c.scrim,
            overlayTint: `${white}0.04)`,
            border: c.glassBorder,
            divider: c.hairline,
            highlight: `${white}0.10)`,
            shadow: 'rgba(0,0,0,0.35)',
            tint: c.coreMuted,
            backdrop: [c.space, c.panel, c.space] as readonly [string, string, string],
            glowPrimary: c.coreGlow,
            glowSecondary: c.coreMuted,
        },

        agent: {
            working: c.core,
            idle: c.off,
            awaitingInput: c.needsYou,
            blocked: c.needsYou,
            unread: c.ready,
            done: c.ready,
            error: c.danger,
            offline: c.off,
            online: c.ready,
            workingGlow: c.coreGlow,
        },
        statusTint: { blocked: c.needsYouMuted, unread: c.readyMuted, working: c.coreMuted },
        kbd: { background: c.raised, border: c.hairlineStrong, text: c.inkSoft },
        skeleton: { base: c.raised, highlight: c.raisedHigh },

        groupped: { background: c.space, chevron: c.inkFaint, sectionTitle: c.inkSoft },
        header: { background: c.space, tint: c.ink },
        switch: {
            track: { active: c.core, inactive: c.raisedHigh },
            thumb: { active: c.onCore, inactive: c.ink },
        },
        fab: { background: c.core, backgroundPressed: c.corePressed, icon: c.onCore },
        radio: { active: c.core, inactive: c.hairlineStrong, dot: c.onCore },
        modal: { border: c.glassBorder },
        button: {
            primary: { background: c.core, tint: c.onCore, disabled: c.raisedHigh },
            secondary: { tint: c.ink },
        },
        input: { background: c.raised, text: c.ink, placeholder: c.inkFaint },
        box: {
            warning: { background: c.needsYouMuted, border: c.needsYou, text: c.ink },
            error: { background: c.dangerMuted, border: c.danger, text: c.ink },
        },

        status: { connected: c.ready, connecting: c.needsYou, disconnected: c.off, error: c.danger, default: c.inkSoft },
        permission: {
            default: c.inkSoft,
            acceptEdits: c.ready,
            bypass: c.danger,
            plan: c.core,
            readOnly: c.inkSoft,
            safeYolo: c.needsYou,
            yolo: c.danger,
        },
        permissionButton: {
            allow: { background: c.core, text: c.onCore },
            deny: { background: c.raised, text: c.ink },
            allowAll: { background: c.coreMuted, text: c.ink },
            inactive: { background: 'transparent', border: c.hairline, text: c.inkFaint },
            selected: { background: c.coreMuted, border: c.core, text: c.ink },
        },

        diff: {
            outline: c.hairline,
            success: c.ready,
            error: c.danger,
            addedBg: c.diffAdded,
            addedBorder: c.diffAddedText,
            addedText: c.diffAddedText,
            removedBg: c.diffRemoved,
            removedBorder: c.diffRemovedText,
            removedText: c.diffRemovedText,
            contextBg: 'transparent',
            contextText: c.inkSoft,
            lineNumberBg: 'transparent',
            lineNumberText: c.inkFaint,
            hunkHeaderBg: c.raised,
            hunkHeaderText: c.inkSoft,
            leadingSpaceDot: c.inkFaint,
            inlineAddedBg: c.diffAdded,
            inlineAddedText: c.diffAddedText,
            inlineRemovedBg: c.diffRemoved,
            inlineRemovedText: c.diffRemovedText,
        },

        userMessageBackground: c.raised,
        userMessageText: c.ink,
        agentMessageText: c.ink,
        agentEventText: c.inkFaint,

        syntaxKeyword: c.core,
        syntaxString: c.diffAddedText,
        syntaxComment: c.inkFaint,
        syntaxNumber: c.needsYou,
        syntaxFunction: c.ink,
        syntaxBracket1: c.inkSoft,
        syntaxBracket2: c.ink,
        syntaxBracket3: c.inkSoft,
        syntaxBracket4: c.ink,
        syntaxBracket5: c.inkSoft,
        syntaxDefault: c.ink,

        gitBranchText: c.inkSoft,
        gitFileCountText: c.inkSoft,
        gitAddedText: c.diffAddedText,
        gitRemovedText: c.diffRemovedText,

        terminal: {
            background: c.space,
            prompt: c.core,
            command: c.ink,
            stdout: c.inkSoft,
            stderr: c.needsYou,
            error: c.danger,
            emptyOutput: c.inkFaint,
        },
    };
}

const elevation = {
    low: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 2 },
        shadowRadius: 6,
        shadowOpacity: Platform.select({ web: 0.08, default: 0 }),
        elevation: Platform.select({ web: 2, default: 0 }),
    },
    medium: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 8 },
        shadowRadius: 18,
        shadowOpacity: Platform.select({ web: 0.12, default: 0 }),
        elevation: Platform.select({ web: 6, default: 0 }),
    },
    high: {
        shadowColor: '#000000',
        shadowOffset: { width: 0, height: 16 },
        shadowRadius: 32,
        shadowOpacity: Platform.select({ web: 0.18, default: 0 }),
        elevation: Platform.select({ web: 12, default: 0 }),
    },
} as const;

function buildTheme(orbit: OrbitTheme) {
    return {
        dark: orbit.dark,
        orbit,
        colors: legacyColors(orbit.colors, orbit.dark),
        elevation,
        ...sharedScales,
    };
}

export const lightTheme = buildTheme(orbitThemeLight);
export const darkTheme = buildTheme(orbitThemeDark);

export type Theme = typeof lightTheme;
