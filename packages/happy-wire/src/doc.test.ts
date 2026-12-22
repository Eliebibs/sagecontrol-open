import { describe, expect, it } from 'vitest';

import {
    DOC_TITLE_MAX_CHARS,
    DOC_WATCH_HOLD_MS,
    deriveDocTitle,
    fileDocPath,
    isFileDocId,
    isPushDocId,
    makeFileDocId,
    makePushDocId,
} from './doc';

describe('doc ids', () => {
    it('round-trips a file id through its path', () => {
        const id = makeFileDocId('wiki/index.md');
        expect(isFileDocId(id)).toBe(true);
        expect(isPushDocId(id)).toBe(false);
        expect(fileDocPath(id)).toBe('wiki/index.md');
    });

    it('keeps a path containing a colon intact', () => {
        const id = makeFileDocId('notes/2026-08-06: standup.md');
        expect(fileDocPath(id)).toBe('notes/2026-08-06: standup.md');
    });

    it('does not treat a pushed id as a path', () => {
        const id = makePushDocId('abc-123');
        expect(isPushDocId(id)).toBe(true);
        expect(fileDocPath(id)).toBeNull();
    });
});

describe('deriveDocTitle', () => {
    it('prefers the frontmatter title', () => {
        const md = ['---', 'type: project', 'title: Quarterly plan', '---', '', '# Something else'].join('\n');
        expect(deriveDocTitle(md, 'plan.md')).toBe('Quarterly plan');
    });

    it('strips quotes around a frontmatter title', () => {
        const md = ['---', 'title: "Q3: the reckoning"', '---', ''].join('\n');
        expect(deriveDocTitle(md, 'q3.md')).toBe('Q3: the reckoning');
    });

    it('falls back to the first H1 when there is no frontmatter title', () => {
        const md = ['---', 'type: note', '---', '', '# The real heading', '', 'body'].join('\n');
        expect(deriveDocTitle(md, 'note.md')).toBe('The real heading');
    });

    it('finds an H1 with no frontmatter at all', () => {
        expect(deriveDocTitle('# Just a heading\n\ntext', 'x.md')).toBe('Just a heading');
    });

    it('ignores a `title:` line that lives in the body, not the frontmatter', () => {
        const md = ['# Heading', '', 'title: not metadata'].join('\n');
        expect(deriveDocTitle(md, 'x.md')).toBe('Heading');
    });

    it('does not mistake a bare # for a heading', () => {
        expect(deriveDocTitle('#hashtag only\n', 'fallback.md')).toBe('fallback.md');
    });

    it('falls back to the filename when nothing else is present', () => {
        expect(deriveDocTitle('just some prose\n', 'notes.md')).toBe('notes.md');
    });

    it('handles CRLF line endings', () => {
        const md = '---\r\ntitle: Windows wrote this\r\n---\r\n\r\nbody';
        expect(deriveDocTitle(md, 'x.md')).toBe('Windows wrote this');
    });

    it('caps a pathological title', () => {
        const md = `# ${'a'.repeat(5_000)}`;
        expect(deriveDocTitle(md, 'x.md')).toHaveLength(DOC_TITLE_MAX_CHARS);
    });

    it('survives an unterminated frontmatter block', () => {
        expect(deriveDocTitle('---\ntitle: incomplete\n', 'x.md')).toBe('x.md');
    });

    it('returns the fallback for empty content', () => {
        expect(deriveDocTitle('', 'empty.md')).toBe('empty.md');
    });
});

describe('watch hold', () => {
    it('stays under the relay RPC ceiling', () => {
        expect(DOC_WATCH_HOLD_MS).toBeLessThan(30_000);
    });
});
