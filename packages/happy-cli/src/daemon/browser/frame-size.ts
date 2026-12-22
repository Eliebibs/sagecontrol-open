export function jpegSize(buffer: Buffer): { width: number; height: number } | null {
    for (let offset = 2; offset + 8 < buffer.length;) {
        if (buffer[offset] !== 0xff) { offset++; continue; }
        const marker = buffer[offset + 1];
        if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
            return { width: buffer.readUInt16BE(offset + 7), height: buffer.readUInt16BE(offset + 5) };
        }
        const length = buffer.readUInt16BE(offset + 2);
        if (length < 2) return null;
        offset += 2 + length;
    }
    return null;
}
