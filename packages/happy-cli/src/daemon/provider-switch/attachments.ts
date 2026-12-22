import axios from 'axios';
import { configuration } from '@/configuration';
import { decryptBlob } from '@/api/encryption';
import { FileEventMessageSchema } from '@/api/types';
import { deriveKey } from '@/utils/deriveKey';
import { cacheAttachments } from '@/utils/attachmentCache';
import type { SessionEncryption } from '../loops/inject';
import type { HistoryEvent } from './history';

export async function materializeHistoryAttachments(options: {
    events: HistoryEvent[]; sessionId: string; token: string; encryption: SessionEncryption;
}): Promise<string> {
    const { sessionId, token, encryption } = options;
    const files = options.events.flatMap((event) => {
        const parsed = FileEventMessageSchema.safeParse(event.body);
        return parsed.success ? [{ seq: event.seq, file: parsed.data.content.data.ev }] : [];
    });
    if (!files.length) return '';
    const key = await deriveKey(encryption.encryptionKey, 'Happy Blobs', encryption.encryptionVariant === 'dataKey' ? ['session'] : ['master']);
    const headers = { Authorization: `Bearer ${token}` };
    const lines: string[] = [];
    const seen = new Map<string, string>();
    for (const { seq, file } of files) {
        let path = seen.get(file.ref);
        if (!path) {
            const request = await axios.post(`${configuration.serverUrl}/v1/sessions/${encodeURIComponent(sessionId)}/attachments/request-download`, { ref: file.ref }, { headers, timeout: 30_000 });
            const url = new URL(request.data.downloadUrl);
            const blob = await axios.get(url.toString(), {
                headers: url.origin === new URL(configuration.serverUrl).origin ? headers : {},
                responseType: 'arraybuffer', timeout: 60_000, maxContentLength: 10 * 1024 * 1024,
            });
            const data = decryptBlob(new Uint8Array(blob.data), key);
            if (!data) throw new Error(`Historical attachment at event ${seq} could not be decrypted`);
            const result = await cacheAttachments([{ name: file.name, mimeType: file.mimeType ?? 'application/octet-stream', data }], { sessionId });
            if (result.failed || !result.cached[0]) throw new Error(`Historical attachment at event ${seq} could not be saved`);
            path = result.cached[0].path;
            seen.set(file.ref, path);
        }
        lines.push(JSON.stringify({ eventSeq: seq, name: file.name, localPath: path }));
    }
    return lines.join('\n');
}
