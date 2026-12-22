import { expect, it } from 'vitest';
import { checkedClipboard, clipboardImage, readPasteEvent } from './clipboard-content';

it('captures text synchronously before the event data becomes unavailable', async () => {
    let available = true;
    const pending = readPasteEvent({ files: [], items: [], getData: () => available ? 'synthetic password' : '' } as unknown as DataTransfer);
    available = false;
    expect(await pending).toEqual({ kind: 'text', text: 'synthetic password' });
});
it('preserves text whitespace and rejects large payloads', () => {
    expect(checkedClipboard({ kind: 'text', text: '  paste\n' })).toEqual({ kind: 'text', text: '  paste\n' });
    expect(() => checkedClipboard({ kind: 'text', text: 'x'.repeat(8193) })).toThrow('8,192');
});
it('converts native data URLs without leaking them into errors', () => {
    expect(clipboardImage('data:image/png;base64,YWJj')).toEqual({ kind: 'image', mimeType: 'image/png', base64: 'YWJj' });
    expect(() => clipboardImage('data:text/html;base64,c2VjcmV0')).toThrow('Use a PNG');
});
it('reports an empty clipboard', async () => {
    await expect(readPasteEvent(null)).rejects.toThrow('no supported text or image');
});
