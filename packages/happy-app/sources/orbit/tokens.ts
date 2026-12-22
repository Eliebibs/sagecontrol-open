import { Platform } from 'react-native';

const ink = {
    space: '#07070C',
    spaceOled: '#000000',
    panel: '#0E0E15',
    raised: '#15151F',
    raisedHigh: '#1C1C28',
    hairline: 'rgba(255,255,255,0.08)',
    hairlineStrong: 'rgba(255,255,255,0.14)',
    text: '#F2F2F7',
    textSoft: '#8E8E9C',
    textFaint: '#55555F',
} as const;

const paper = {
    space: '#F4F4F8',
    panel: '#FFFFFF',
    raised: '#EEEEF3',
    raisedHigh: '#E6E6ED',
    hairline: '#E3E3EA',
    hairlineStrong: '#D2D2DC',
    text: '#121218',
    textSoft: '#5F5F6C',
    textFaint: '#9A9AA6',
} as const;

const violet = {
    core: '#8B7CFF',
    coreBright: '#AFA4FF',
    corePressed: '#7466E8',
    coreLight: '#6A5BF0',
    coreLightBright: '#7F72F5',
    coreLightPressed: '#5A4BDC',
} as const;

const signal = {
    amber: '#FFB454',
    amberLight: '#D98500',
    green: '#45D483',
    greenLight: '#159A52',
    red: '#FF5E6E',
    redLight: '#E0404F',
    blue: '#6FA6FF',
    blueLight: '#3558E0',
} as const;

export type OrbitColors = {
    space: string;
    panel: string;
    raised: string;
    raisedHigh: string;
    skeleton: string;
    skeletonHighlight: string;
    hairline: string;
    hairlineStrong: string;

    ink: string;
    inkSoft: string;
    inkFaint: string;
    link: string;

    core: string;
    coreBright: string;
    corePressed: string;
    coreMuted: string;
    coreGlow: string;
    onCore: string;

    needsYou: string;
    needsYouMuted: string;
    ready: string;
    readyMuted: string;
    off: string;
    danger: string;
    dangerMuted: string;

    glass: string;
    glassStrong: string;
    glassBorder: string;
    scrim: string;
    focusScrim: string;

    diffAdded: string;
    diffAddedText: string;
    diffRemoved: string;
    diffRemovedText: string;

    chartSeries: readonly [string, string, string, string, string, string];
    chartGrid: string;
    chartAxis: string;
};

const isNativePhone = Platform.OS === 'ios' || Platform.OS === 'android';

export const orbitDark: OrbitColors = {
    space: isNativePhone ? ink.spaceOled : ink.space,
    panel: ink.panel,
    raised: ink.raised,
    raisedHigh: ink.raisedHigh,
    skeleton: ink.raised,
    skeletonHighlight: ink.raisedHigh,
    hairline: ink.hairline,
    hairlineStrong: ink.hairlineStrong,

    ink: ink.text,
    inkSoft: ink.textSoft,
    inkFaint: ink.textFaint,
    link: signal.blue,

    core: violet.core,
    coreBright: violet.coreBright,
    corePressed: violet.corePressed,
    coreMuted: 'rgba(139,124,255,0.16)',
    coreGlow: 'rgba(139,124,255,0.38)',
    onCore: '#FFFFFF',

    needsYou: signal.amber,
    needsYouMuted: 'rgba(255,180,84,0.14)',
    ready: signal.green,
    readyMuted: 'rgba(69,212,131,0.14)',
    off: '#4A4A55',
    danger: signal.red,
    dangerMuted: 'rgba(255,94,110,0.14)',

    chartSeries: [violet.core, '#D95926', '#199E70', '#C98500', '#D55181', '#3987E5'],
    chartGrid: 'rgba(255,255,255,0.08)',
    chartAxis: ink.textFaint,

    glass: 'rgba(18,18,28,0.72)',
    glassStrong: 'rgba(14,14,21,0.88)',
    glassBorder: 'rgba(255,255,255,0.10)',
    scrim: 'rgba(0,0,0,0.55)',
    focusScrim: 'rgba(7,7,12,0.42)',

    diffAdded: 'rgba(69,212,131,0.12)',
    diffAddedText: '#7FE3A8',
    diffRemoved: 'rgba(255,94,110,0.12)',
    diffRemovedText: '#FF8F9A',
};

export const orbitLight: OrbitColors = {
    space: paper.space,
    panel: paper.panel,
    raised: paper.raised,
    raisedHigh: paper.raisedHigh,
    skeleton: paper.raised,
    skeletonHighlight: paper.raisedHigh,
    hairline: paper.hairline,
    hairlineStrong: paper.hairlineStrong,

    ink: paper.text,
    inkSoft: paper.textSoft,
    inkFaint: paper.textFaint,
    link: signal.blueLight,

    core: violet.coreLight,
    coreBright: violet.coreLightBright,
    corePressed: violet.coreLightPressed,
    coreMuted: 'rgba(106,91,240,0.12)',
    coreGlow: 'rgba(106,91,240,0.24)',
    onCore: '#FFFFFF',

    needsYou: signal.amberLight,
    needsYouMuted: 'rgba(217,133,0,0.10)',
    ready: signal.greenLight,
    readyMuted: 'rgba(21,154,82,0.10)',
    off: '#B5B5C0',
    danger: signal.redLight,
    dangerMuted: 'rgba(224,64,79,0.10)',

    chartSeries: ['#6250D6', '#EB6834', '#1BAF7A', '#EDA100', '#E87BA4', '#2A78D6'],
    chartGrid: '#E9E9EF',
    chartAxis: '#8A8A96',

    glass: 'rgba(255,255,255,0.78)',
    glassStrong: 'rgba(255,255,255,0.92)',
    glassBorder: 'rgba(0,0,0,0.08)',
    scrim: 'rgba(10,10,20,0.35)',
    focusScrim: 'rgba(10,10,20,0.22)',

    diffAdded: 'rgba(21,154,82,0.10)',
    diffAddedText: '#0E7A3F',
    diffRemoved: 'rgba(224,64,79,0.10)',
    diffRemovedText: '#B82A39',
};

const systemSans = Platform.select({
    ios: 'System',
    android: 'sans-serif',
    default: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Inter", system-ui, sans-serif',
}) as string;

const systemMono = Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: '"SF Mono", ui-monospace, Menlo, Consolas, monospace',
}) as string;

export const orbitType = {
    family: { sans: systemSans, mono: systemMono },
    weight: { regular: '400', semibold: '600' } as const,
    title: { size: 22, lineHeight: 28, tracking: -0.4 },
    head: { size: 17, lineHeight: 22, tracking: -0.2 },
    body: { size: 15, lineHeight: 20, tracking: 0 },
    label: { size: 13, lineHeight: 18, tracking: 0 },
    micro: { size: 11, lineHeight: 14, tracking: 0.4 },
    mono: { size: 13, lineHeight: 18, tracking: 0 },
} as const;

export const orbitSpace = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 24, 6: 32 } as const;

export const orbitRadius = { chip: 6, control: 10, card: 12, float: 16, sheet: 24, round: 9999 } as const;

export const orbitSize = {
    rowPhone: 48,
    rowDesktop: 36,
    touch: 44,
    icon: 18,
    iconSmall: 16,
    glyph: 10,
    fleetWidth: 248,
    fleetRail: 56,
    inspectorWidth: 328,
    stageMaxWidth: 880,
    focusMaxWidth: 1120,
    focusBlur: 6,
} as const;

export const orbitMotion = {
    duration: { tap: 120, move: 200, enter: 320, breathe: 2000 },
    easing: {
        tap: 'cubic-bezier(0.2, 0, 0, 1)',
        move: 'cubic-bezier(0.4, 0, 0.2, 1)',
        enter: 'cubic-bezier(0.16, 1, 0.3, 1)',
        exit: 'cubic-bezier(0.4, 0, 1, 1)',
    },
    bezier: {
        tap: [0.2, 0, 0, 1],
        move: [0.4, 0, 0.2, 1],
        enter: [0.16, 1, 0.3, 1],
        exit: [0.4, 0, 1, 1],
    },
    pressScale: 0.97,
    pressDim: 0.85,
    disabledDim: 0.4,
} as const;

export type OrbitTheme = {
    dark: boolean;
    colors: OrbitColors;
    type: typeof orbitType;
    space: typeof orbitSpace;
    radius: typeof orbitRadius;
    size: typeof orbitSize;
    motion: typeof orbitMotion;
};

export const orbitThemeDark: OrbitTheme = {
    dark: true, colors: orbitDark, type: orbitType, space: orbitSpace, radius: orbitRadius, size: orbitSize, motion: orbitMotion,
};
export const orbitThemeLight: OrbitTheme = {
    dark: false, colors: orbitLight, type: orbitType, space: orbitSpace, radius: orbitRadius, size: orbitSize, motion: orbitMotion,
};
