export function hiddenEdges(offsetX: number, viewportWidth: number, contentWidth: number): { left: boolean; right: boolean } {
    const overflow = contentWidth - viewportWidth;
    if (overflow <= 1) return { left: false, right: false };
    return { left: offsetX > 1, right: overflow - offsetX > 1 };
}
