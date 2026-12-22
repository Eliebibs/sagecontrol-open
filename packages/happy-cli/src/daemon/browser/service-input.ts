import type { Page } from 'playwright-core';
import type { BrowserInputEvent } from '@slopus/happy-wire';
import { logger } from '@/ui/logger';
import { errMessage } from './service-utils';

type MouseButton = 'left' | 'right' | 'middle';
interface PendingInput { event?: BrowserInputEvent; action?: () => Promise<void>; resolve: () => void }
const MODIFIERS = [['Alt', 1], ['Control', 2], ['Meta', 4], ['Shift', 8]] as const;

export class BrowserInputQueue {
    private pending: PendingInput[] = [];
    private running = false;
    private active: BrowserInputEvent | null = null;
    private keys = new Set<string>();
    private buttons = new Set<MouseButton>();

    constructor(private readonly getPage: () => Page) { }

    get hasHeldInput(): boolean {
        const startsHold = (event: BrowserInputEvent | null) =>
            (event?.kind === 'mouse' && event.type === 'mousePressed')
            || (event?.kind === 'key' && event.type === 'keyDown');
        return this.keys.size > 0 || this.buttons.size > 0 || startsHold(this.active)
            || this.pending.some(({ event }) => startsHold(event ?? null));
    }

    enqueue(event: BrowserInputEvent): Promise<void> {
        return new Promise((resolve) => {
            const previous = this.pending.at(-1);
            if (previous?.event?.kind === 'mouse' && event.kind === 'mouse'
                && previous.event.type === event.type
                && (event.type === 'mouseMoved' || event.type === 'mouseWheel')
                && previous.event.modifiers === event.modifiers) {
                if (event.type === 'mouseWheel') {
                    event = { ...event,
                        deltaX: (previous.event.deltaX ?? 0) + (event.deltaX ?? 0),
                        deltaY: (previous.event.deltaY ?? 0) + (event.deltaY ?? 0) };
                }
                this.pending.pop()?.resolve();
            }
            this.pending.push({ event, resolve });
            if (!this.running) void this.drain();
        });
    }

    run<T>(action: () => Promise<T>): Promise<T> {
        return new Promise((resolve, reject) => {
            this.pending.push({ resolve: () => {}, action: async () => {
                try { resolve(await action()); } catch (error) { reject(error); }
            } });
            if (!this.running) void this.drain();
        });
    }

    private async drain(): Promise<void> {
        this.running = true;
        while (this.pending.length) {
            const next = this.pending.shift()!;
            this.active = next.event ?? null;
            try {
                if (next.action) await next.action();
                else if (next.event) await this.apply(next.event);
            }
            catch (error) { logger.debug('[BROWSER] input dispatch failed', errMessage(error)); }
            finally { this.active = null; next.resolve(); }
        }
        this.running = false;
    }

    private async apply(event: BrowserInputEvent): Promise<void> {
        const page = this.getPage();
        if (page.isClosed()) { this.keys.clear(); this.buttons.clear(); return; }
        if (event.kind === 'reset') {
            for (const key of this.keys) await page.keyboard.up(key).catch(() => { });
            for (const button of this.buttons) await page.mouse.up({ button }).catch(() => { });
            this.keys.clear(); this.buttons.clear();
            return;
        }
        if (event.modifiers !== undefined) {
            for (const [key, mask] of MODIFIERS) {
                if (event.kind === 'key' && event.key === key) continue;
                const pressed = (event.modifiers & mask) !== 0;
                if (pressed === this.keys.has(key)) continue;
                if (pressed) { await page.keyboard.down(key); this.keys.add(key); }
                else { await page.keyboard.up(key); this.keys.delete(key); }
            }
        }
        if (event.kind === 'key') {
            if (event.type === 'char' && event.text) await page.keyboard.insertText(event.text);
            if (event.type === 'keyDown' && event.key) {
                await page.keyboard.down(event.key); this.keys.add(event.key);
            }
            if (event.type === 'keyUp' && event.key) {
                await page.keyboard.up(event.key); this.keys.delete(event.key);
            }
            return;
        }
        const button = event.button && event.button !== 'none' ? event.button : 'left';
        await page.mouse.move(event.x, event.y);
        if (event.type === 'mousePressed') {
            await page.mouse.down({ button, clickCount: event.clickCount ?? 1 });
            this.buttons.add(button);
        } else if (event.type === 'mouseReleased') {
            await page.mouse.up({ button, clickCount: event.clickCount ?? 1 });
            this.buttons.delete(button);
        } else if (event.type === 'mouseWheel') {
            await page.mouse.wheel(event.deltaX ?? 0, event.deltaY ?? 0);
        }
    }
}
