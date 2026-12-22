import { z } from 'zod';

export const DOC_TOOL_NAMES = ['doc_open', 'doc_read', 'doc_list', 'doc_write'] as const;

export type DocToolName = (typeof DOC_TOOL_NAMES)[number];

export const docToolInputSchemas = {
  doc_open: {
    path: z
      .string()
      .optional()
      .describe(
        'Project-relative path of a markdown file to show, e.g. "docs/plan.md". Use this for a file that exists on disk.',
      ),
    content: z
      .string()
      .optional()
      .describe(
        'Markdown to show directly, when there is no file — a generated report, a comparison, a summary. Stored as an ephemeral document and shown immediately.',
      ),
    title: z
      .string()
      .optional()
      .describe('Title for content you pass inline. Ignored when opening a file (its own title wins).'),
    docId: z
      .string()
      .optional()
      .describe('An existing document id from doc_list or a previous doc_write.'),
  },
  doc_read: {
    docId: z.string().describe('Document id from doc_list, or "file:<project-relative-path>".'),
  },
  doc_list: {},
  doc_write: {
    content: z.string().describe('The full markdown body. Replaces the document; there is no patch.'),
    docId: z
      .string()
      .optional()
      .describe('Existing ephemeral document id to replace. Omit to create a new one. File documents are read-only.'),
    title: z.string().optional().describe('Title shown in the rail. Defaults to the first heading.'),
  },
} as const;

export const docToolMeta: Record<DocToolName, { title: string; description: string }> = {
  doc_open: {
    title: 'Open Document',
    description:
      'Put a markdown document on the human\'s screen — the doc pane in this workspace tab, and their phone. Use it whenever you want them to LOOK at something with you: a plan you just wrote, a file you are about to change, a generated report, a comparison. Pass `path` for a file on disk, or `content` for markdown you generate inline. It opens a pane if none is open and retargets the existing one otherwise, and the document also earns a chip above the composer so it stays one tap away after the chat scrolls past. You are both reading the same document: when you edit the file, their view updates within about a second. Say it is on their screen; do not say "as you can see" — you cannot see their screen, and if their app is closed the document is waiting rather than visible.',
  },
  doc_read: {
    title: 'Read Document',
    description:
      'Read a document\'s current content — including one the human may have edited since you last looked. Returns the body plus a `revision` hash you can compare later to tell whether anything actually changed.',
  },
  doc_list: {
    title: 'List Documents',
    description:
      'List the markdown documents in this project (title, id, size, last change) plus any ephemeral documents you have written. Use it to find what to open rather than guessing a path.',
  },
  doc_write: {
    title: 'Write Document',
    description:
      'Create or replace an EPHEMERAL document — one you generate rather than one on disk (a report, a table, a live status view). Returns its id, which you can pass to doc_open. To change a real file, edit the file: sageMD renders it live and the pane updates on its own. Files are read-only through this tool, deliberately.',
  },
};
