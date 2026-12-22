import { BROWSER_PASTE_IMAGE_MAX_BYTES, BrowserPasteContentSchema, type BrowserPasteContent } from '@slopus/happy-wire';

export function checkedClipboard(content: BrowserPasteContent): BrowserPasteContent {
    if (!BrowserPasteContentSchema.safeParse(content).success) throw new Error('Paste supports text up to 8,192 characters or an image up to 8 MB.');
    return content;
}

export function clipboardImage(dataUrl: string): BrowserPasteContent {
    const comma = dataUrl.indexOf(',');
    const mimeType = dataUrl.slice(5, comma).replace(';base64', '');
    if (!dataUrl.startsWith('data:') || !dataUrl.slice(0, comma).endsWith(';base64')
        || !['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(mimeType)) {
        throw new Error('Use a PNG, JPEG, WebP or GIF image.');
    }
    return checkedClipboard({ kind: 'image', mimeType: mimeType as 'image/png', base64: dataUrl.slice(comma + 1) });
}

export function clipboardFile(file: Blob): Promise<BrowserPasteContent> {
    if (file.size > BROWSER_PASTE_IMAGE_MAX_BYTES) return Promise.reject(new Error('This image is too large to paste. Use an image under 8 MB.'));
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read this clipboard image.'));
        reader.onload = () => {
            try { resolve(clipboardImage(String(reader.result))); }
            catch (error) { reject(error); }
        };
        reader.readAsDataURL(file);
    });
}

export function readPasteEvent(data: DataTransfer | null): Promise<BrowserPasteContent> {
    const files = Array.from(data?.files ?? []);
    const file = files.find((candidate) => candidate.type.startsWith('image/'))
        ?? Array.from(data?.items ?? []).find((item) => item.kind === 'file' && item.type.startsWith('image/'))?.getAsFile();
    const text = data?.getData('text/plain') ?? '';
    if (file) return clipboardFile(file);
    if (text) return Promise.resolve(checkedClipboard({ kind: 'text', text }));
    return Promise.reject(new Error('The clipboard has no supported text or image.'));
}
