/// <reference lib="dom" />
import type { Frame, Page } from 'playwright-core';
import { BROWSER_PASTE_IMAGE_MAX_BYTES, BrowserPasteContentSchema, type BrowserOpResult, type BrowserPasteContent } from '@slopus/happy-wire';

async function focusedFrame(page: Page): Promise<Frame> {
    let frame = page.mainFrame();
    while (true) {
        const active = await frame.evaluateHandle(() => {
            let element = document.activeElement;
            while (element?.shadowRoot?.activeElement) element = element.shadowRoot.activeElement;
            return element;
        });
        const child = await active.asElement()?.contentFrame();
        await active.dispose();
        if (!child) return frame;
        frame = child;
    }
}

function validImage(content: Extract<BrowserPasteContent, { kind: 'image' }>): boolean {
    const bytes = Buffer.from(content.base64, 'base64');
    if (!bytes.length || bytes.length > BROWSER_PASTE_IMAGE_MAX_BYTES || bytes.toString('base64') !== content.base64) return false;
    switch (content.mimeType) {
        case 'image/png': return bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
        case 'image/jpeg': return bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255;
        case 'image/gif': return /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString());
        case 'image/webp': return bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP';
    }
}

export async function pasteOnPage(page: Page, raw: BrowserPasteContent): Promise<BrowserOpResult> {
    const parsed = BrowserPasteContentSchema.safeParse(raw);
    if (!parsed.success) return { ok: false, error: 'Paste supports text up to 8,192 characters or an image up to 8 MB.' };
    const content = parsed.data;
    if (content.kind === 'image' && !validImage(content)) return { ok: false, error: 'This clipboard image is invalid or too large. Use a PNG, JPEG, WebP or GIF under 8 MB.' };
    try {
        const frame = await focusedFrame(page);
        const outcome = await frame.evaluate((clipboard) => {
            let target = document.activeElement;
            while (target?.shadowRoot?.activeElement) target = target.shadowRoot.activeElement;
            if (!target) return 'unsupported';
            const textField = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target : null;
            const editable = target instanceof HTMLElement && target.isContentEditable;
            if (textField && (textField.disabled || textField.readOnly)) return 'unsupported';
            const transfer = new DataTransfer();
            if (clipboard.kind === 'text') transfer.setData('text/plain', clipboard.text);
            else {
                const bytes = Uint8Array.from(atob(clipboard.base64), (character) => character.charCodeAt(0));
                const extension = clipboard.mimeType.split('/')[1].replace('jpeg', 'jpg');
                transfer.items.add(new File([bytes], `pasted-image.${extension}`, { type: clipboard.mimeType }));
                if (target instanceof HTMLInputElement && target.type === 'file') {
                    target.files = transfer.files;
                    target.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
                    target.dispatchEvent(new Event('change', { bubbles: true }));
                    return 'handled';
                }
            }
            const paste = new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true, composed: true });
            if (!target.dispatchEvent(paste)) return 'handled';
            if (clipboard.kind === 'text') return textField || editable ? 'insertText' : 'unsupported';
            if (editable && document.execCommand('insertImage', false, `data:${clipboard.mimeType};base64,${clipboard.base64}`)) return 'handled';
            return 'unsupported';
        }, content);
        if (outcome === 'insertText' && content.kind === 'text') await page.keyboard.insertText(content.text);
        if (outcome === 'unsupported') return { ok: false, error: content.kind === 'image'
            ? 'This field does not accept image paste. Select an image editor or upload field and try again.'
            : 'Select an editable page field, then paste again.' };
        return { ok: true };
    } catch {
        return { ok: false, error: 'Could not paste into this page. Select the field and try again.' };
    }
}
