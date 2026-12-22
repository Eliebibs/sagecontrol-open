import { randomUUID } from 'node:crypto';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join, relative, resolve } from 'node:path';

import { configuration } from '@/configuration';
import { logger } from '@/ui/logger';
import type { PendingAttachment } from '@/utils/MessageQueue2';

export type CachedAttachment = {
    name: string;
    path: string;
    size: number;
};

export function resolveAttachmentCacheDir(opts: {
    sessionId: string;
    cacheRootDir?: string;
}): string {
    const cacheRoot = resolve(opts.cacheRootDir ?? join(configuration.happyHomeDir, 'attachment-cache'));
    const cacheDir = resolve(cacheRoot, sanitizePathSegment(opts.sessionId));
    const relativePath = relative(cacheRoot, cacheDir);
    if (relativePath.startsWith('..') || isAbsolute(relativePath)) {
        return join(cacheRoot, 'invalid-session');
    }
    return cacheDir;
}

export function sanitizePathSegment(value: string): string {
    const sanitized = value
        .trim()
        .replace(/[\\/]+/g, '_')
        .replace(/\.+/g, '_')
        .replace(/[^a-zA-Z0-9._-]/g, '_')
        .replace(/^_+|_+$/g, '');
    return sanitized.length > 0 ? sanitized : 'unknown';
}

function cacheFileName(name: string): string {
    const safe = sanitizePathSegment(name).slice(-96);
    return `${randomUUID().slice(0, 8)}-${safe || 'attachment'}`;
}

export async function cacheAttachments(
    attachments: PendingAttachment[],
    opts: { sessionId: string; cacheRootDir?: string },
): Promise<{ cached: CachedAttachment[]; failed: number }> {
    if (attachments.length === 0) return { cached: [], failed: 0 };

    const cacheDir = resolveAttachmentCacheDir(opts);
    const cached: CachedAttachment[] = [];
    let failed = 0;

    for (const attachment of attachments) {
        try {
            await mkdir(cacheDir, { recursive: true, mode: 0o700 });
            await chmod(cacheDir, 0o700);
            const path = join(cacheDir, cacheFileName(attachment.name));
            await writeFile(path, Buffer.from(attachment.data), { mode: 0o600 });
            cached.push({ name: attachment.name, path, size: attachment.data.length });
        } catch (error) {
            logger.debug('[attachments] Failed to cache file attachment', {
                mimeType: attachment.mimeType,
                size: attachment.data.length,
                errorName: error instanceof Error ? error.name : typeof error,
            });
            failed += 1;
        }
    }

    return { cached, failed };
}

export function describeCachedAttachments(cached: CachedAttachment[]): string {
    if (cached.length === 0) return '';
    const lines = cached.map(c => `- ${c.name} → ${c.path}`);
    const header = cached.length === 1
        ? 'The user attached a file to this message:'
        : `The user attached ${cached.length} files to this message:`;
    return `${header}\n${lines.join('\n')}`;
}
