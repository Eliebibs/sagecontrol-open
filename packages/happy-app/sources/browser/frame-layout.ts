import type { ViewportSize } from './viewport-input';

export function frameLayout(box: ViewportSize & { x?: number; y?: number }, page: ViewportSize, pixelRatio: number) {
    const density = Math.max(1, pixelRatio || 1);
    const native = Math.abs(box.width - page.width) < 1 && Math.abs(box.height - page.height) < 1;
    const scale = native ? 1 : Math.min(box.width / page.width, box.height / page.height);
    const width = page.width * scale;
    const height = page.height * scale;
    return {
        width, height,
        left: Math.round(((box.x ?? 0) + (box.width - width) / 2) * density) / density - (box.x ?? 0),
        top: Math.round(((box.y ?? 0) + (box.height - height) / 2) * density) / density - (box.y ?? 0),
    };
}
