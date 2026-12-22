import { describe, it, expect } from 'vitest';
import { getFilesFromClipboard, getFilesFromDrop } from './pasteFiles.web';

const file = (name: string, type: string) => ({ name, type, size: 4 }) as unknown as File;

function dropEventWithItems(entries: Array<{ file: File | null; isDirectory: boolean }>) {
    return {
        dataTransfer: {
            items: entries.map((e) => ({
                kind: 'file',
                getAsFile: () => e.file,
                webkitGetAsEntry: () => ({ isDirectory: e.isDirectory, name: e.file?.name ?? 'folder' }),
            })),
            files: [],
        },
    } as unknown as DragEvent;
}

describe('drop extraction is synchronous', () => {
    it('getFilesFromDrop returns a value, not a Promise', () => {
        const result = getFilesFromDrop(dropEventWithItems([{ file: file('a.png', 'image/png'), isDirectory: false }]));
        expect(result).not.toBeInstanceOf(Promise);
        expect(result.files).toHaveLength(1);
    });

    it('getFilesFromClipboard returns a value, not a Promise', () => {
        const event = {
            clipboardData: { items: [{ kind: 'file', getAsFile: () => file('p.png', 'image/png') }] },
        } as unknown as ClipboardEvent;
        const result = getFilesFromClipboard(event);
        expect(result).not.toBeInstanceOf(Promise);
        expect(result).toHaveLength(1);
    });
});

describe('getFilesFromDrop', () => {
    it('reports directories separately instead of attaching them', () => {
        const { files, directories } = getFilesFromDrop(dropEventWithItems([
            { file: file('shot.png', 'image/png'), isDirectory: false },
            { file: file('stuff', ''), isDirectory: true },
        ]));
        expect(files.map(f => f.name)).toEqual(['shot.png']);
        expect(directories).toEqual(['stuff']);
    });

    it('keeps non-image files rather than dropping them silently', () => {
        const { files } = getFilesFromDrop(dropEventWithItems([
            { file: file('notes.pdf', 'application/pdf'), isDirectory: false },
        ]));
        expect(files.map(f => f.name)).toEqual(['notes.pdf']);
    });

    it('falls back to dataTransfer.files when there is no item list', () => {
        const event = {
            dataTransfer: { items: [], files: [file('fallback.png', 'image/png')] },
        } as unknown as DragEvent;
        expect(getFilesFromDrop(event).files.map(f => f.name)).toEqual(['fallback.png']);
    });

    it('returns empty for a drag carrying no dataTransfer', () => {
        expect(getFilesFromDrop({} as DragEvent)).toEqual({ files: [], directories: [] });
    });
});
