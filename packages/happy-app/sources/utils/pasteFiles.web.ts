import type { AttachmentPreview } from '@/sync/attachmentTypes';

export type DroppedItems = {
    files: File[];
    directories: string[];
};

export function getFilesFromClipboard(event: ClipboardEvent): File[] {
    const items = event.clipboardData?.items;
    if (!items) return [];

    const files: File[] = [];
    for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.kind !== 'file') continue;
        const file = item.getAsFile();
        if (file) files.push(file);
    }
    return files;
}

export function getFilesFromDrop(event: DragEvent): DroppedItems {
    const transfer = event.dataTransfer;
    if (!transfer) return { files: [], directories: [] };

    const files: File[] = [];
    const directories: string[] = [];

    const items = transfer.items;
    if (items && items.length > 0) {
        for (let i = 0; i < items.length; i++) {
            const item = items[i];
            if (item.kind !== 'file') continue;
            const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null;
            const file = item.getAsFile();
            if (entry?.isDirectory) {
                directories.push(entry.name || file?.name || 'folder');
                continue;
            }
            if (file) files.push(file);
        }
        return { files, directories };
    }

    const list = transfer.files;
    for (let i = 0; i < list.length; i++) files.push(list[i]);
    return { files, directories };
}

export async function fileToAttachmentPreview(
    file: File,
    generateThumbhash: (uri: string, w: number, h: number) => Promise<string | undefined>,
): Promise<Omit<AttachmentPreview, 'id'> | null> {
    let uri: string;
    try {
        uri = URL.createObjectURL(file);
    } catch {
        return null;
    }

    const mimeType = file.type || 'application/octet-stream';
    const name = file.name || `attachment_${Date.now()}`;
    const asFile: Omit<AttachmentPreview, 'id'> = {
        kind: 'file',
        uri,
        width: 0,
        height: 0,
        size: file.size,
        name,
        mimeType,
    };

    if (!file.type.startsWith('image/')) return asFile;

    try {
        const { width, height } = await new Promise<{ width: number; height: number }>((resolve, reject) => {
            const img = new Image();
            const timeout = setTimeout(() => reject(new Error('timeout')), 5000);
            img.onload = () => {
                clearTimeout(timeout);
                resolve({ width: img.naturalWidth, height: img.naturalHeight });
            };
            img.onerror = () => {
                clearTimeout(timeout);
                reject(new Error('load error'));
            };
            img.src = uri;
        });

        if (width <= 0 || height <= 0) return asFile;

        return {
            kind: 'image',
            uri,
            width,
            height,
            size: file.size,
            name: file.name || `paste_${Date.now()}.png`,
            mimeType,
            thumbhash: await generateThumbhash(uri, width, height),
        };
    } catch {
        return asFile;
    }
}
