import * as z from 'zod';

export const DOC_READ_MAX_BYTES = 1024 * 1024;

export const DOC_WRITE_MAX_BYTES = 1024 * 1024;

export const DOC_PATH_MAX_BYTES = 1024;

export const DOC_LIST_MAX = 200;

export const DOC_WATCH_HOLD_MS = 20_000;

export const DOC_WATCH_DEBOUNCE_MS = 150;

export const DOC_PUSH_STORE_MAX_DOCS = 100;
export const DOC_PUSH_STORE_MAX_BYTES = 20 * 1024 * 1024;

export const DOC_ALLOWED_EXTENSIONS = ['.md', '.markdown', '.txt'] as const;

export const DOC_TITLE_MAX_CHARS = 200;

export const DOC_ID_MAX_BYTES = 1200;

export function isFileDocId(id: string): boolean {
    return id.startsWith('file:');
}

export function isPushDocId(id: string): boolean {
    return id.startsWith('push:');
}

export function fileDocPath(id: string): string | null {
    return isFileDocId(id) ? id.slice('file:'.length) : null;
}

export function makeFileDocId(relPath: string): string {
    return `file:${relPath}`;
}

export function makePushDocId(uuid: string): string {
    return `push:${uuid}`;
}

export const DocMetaSchema = z.object({
    id: z.string(),
    title: z.string(),
    revision: z.string(),
    path: z.string().optional(),
    size: z.number(),
    updatedAt: z.number(),
    ephemeral: z.boolean().optional(),
});
export type DocMeta = z.infer<typeof DocMetaSchema>;

export const DocListParamsSchema = z.object({
    sessionId: z.string(),
});
export type DocListParams = z.infer<typeof DocListParamsSchema>;

export const DocListResultSchema = z.object({
    ok: z.boolean(),
    docs: z.array(DocMetaSchema).optional(),
    truncated: z.boolean().optional(),
    error: z.string().optional(),
});
export type DocListResult = z.infer<typeof DocListResultSchema>;

export const DocReadParamsSchema = z.object({
    sessionId: z.string(),
    docId: z.string(),
});
export type DocReadParams = z.infer<typeof DocReadParamsSchema>;

export const DocReadResultSchema = z.object({
    ok: z.boolean(),
    meta: DocMetaSchema.optional(),
    content: z.string().optional(),
    truncated: z.boolean().optional(),
    error: z.string().optional(),
});
export type DocReadResult = z.infer<typeof DocReadResultSchema>;

export const DocWatchParamsSchema = z.object({
    sessionId: z.string(),
    docId: z.string(),
    revision: z.string().optional(),
});
export type DocWatchParams = z.infer<typeof DocWatchParamsSchema>;

export const DocWatchResultSchema = z.object({
    ok: z.boolean(),
    timedOut: z.boolean().optional(),
    meta: DocMetaSchema.optional(),
    gone: z.boolean().optional(),
    focus: DocMetaSchema.optional(),
    error: z.string().optional(),
});
export type DocWatchResult = z.infer<typeof DocWatchResultSchema>;

export const DocWriteParamsSchema = z.object({
    sessionId: z.string(),
    docId: z.string().optional(),
    title: z.string().optional(),
    content: z.string(),
});
export type DocWriteParams = z.infer<typeof DocWriteParamsSchema>;

export const DocWriteResultSchema = z.object({
    ok: z.boolean(),
    meta: DocMetaSchema.optional(),
    error: z.string().optional(),
});
export type DocWriteResult = z.infer<typeof DocWriteResultSchema>;

export function deriveDocTitle(content: string, fallback: string): string {
    const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(content);
    if (frontmatter) {
        for (const line of frontmatter[1].split(/\r?\n/)) {
            const match = /^title:\s*(.+?)\s*$/.exec(line);
            if (match) {
                const value = match[1].replace(/^['"]|['"]$/g, '').trim();
                if (value) return value.slice(0, DOC_TITLE_MAX_CHARS);
            }
        }
    }
    const body = frontmatter ? content.slice(frontmatter[0].length) : content;
    const heading = /^[ \t]*#[ \t]+(.+?)[ \t]*$/m.exec(body);
    if (heading) {
        const value = heading[1].replace(/#+\s*$/, '').trim();
        if (value) return value.slice(0, DOC_TITLE_MAX_CHARS);
    }
    return fallback.slice(0, DOC_TITLE_MAX_CHARS);
}
