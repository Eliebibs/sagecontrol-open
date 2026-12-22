export const SIDEBAR_MIN_CONTAINER_WIDTH = 1100;

export type WikiAffordanceInput = {
    hasWikiFacet: boolean;
    containerWidth: number;
    isDesktopSurface: boolean;
    surfacePrerequisitesMet: boolean;
};

export type WikiAffordance =
    | { kind: 'hidden' }
    | { kind: 'dock' }
    | { kind: 'route' };

export function getWikiAffordance(input: WikiAffordanceInput): WikiAffordance {
    if (!input.hasWikiFacet) return { kind: 'hidden' };
    const canDock = input.isDesktopSurface
        && input.surfacePrerequisitesMet
        && input.containerWidth >= SIDEBAR_MIN_CONTAINER_WIDTH;
    return canDock ? { kind: 'dock' } : { kind: 'route' };
}
