export interface ViewportSize { width: number; height: number }
export interface Point { x: number; y: number }
const TOUCH_SLOP = 8;

export function pagePoint(point: Point, box: ViewportSize, page: ViewportSize, captured = false): Point | null {
    if (box.width <= 0 || box.height <= 0 || page.width <= 0 || page.height <= 0) return null;
    const scale = Math.min(box.width / page.width, box.height / page.height);
    const x = (point.x - (box.width - page.width * scale) / 2) / scale;
    const y = (point.y - (box.height - page.height * scale) / 2) / scale;
    if (captured) return { x: Math.max(0, Math.min(page.width - 1, x)), y: Math.max(0, Math.min(page.height - 1, y)) };
    if (x < 0 || y < 0 || x >= page.width || y >= page.height) return null;
    return { x, y };
}

export function pageScale(box: ViewportSize, page: ViewportSize): number {
    if (!page.width || !page.height) return 1;
    return Math.min(box.width / page.width, box.height / page.height) || 1;
}

export function wheelPixels(delta: number, mode: number, pageHeight: number): number {
    const LINE_HEIGHT = 16;
    return delta * (mode === 1 ? LINE_HEIGHT : mode === 2 ? pageHeight : 1);
}

export class TouchIntent {
    private start: Point | null = null;
    private previous: Point | null = null;
    private scrolling = false;

    begin(point: Point): void { this.start = point; this.previous = point; this.scrolling = false; }

    move(point: Point): Point | null {
        if (!this.start || !this.previous) return null;
        if (!this.scrolling && Math.hypot(point.x - this.start.x, point.y - this.start.y) < TOUCH_SLOP) return null;
        this.scrolling = true;
        const delta = { x: this.previous.x - point.x, y: this.previous.y - point.y };
        this.previous = point;
        return delta;
    }

    end(): Point | null {
        const tap = this.scrolling ? null : this.start;
        this.cancel();
        return tap;
    }

    cancel(): void { this.start = null; this.previous = null; this.scrolling = false; }
}
