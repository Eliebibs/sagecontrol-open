import { describe, it, expect } from 'vitest';
import { isAbsoluteFilePath } from './filePathDetection';

describe('isAbsoluteFilePath', () => {
    it('accepts absolute POSIX paths', () => {
        expect(isAbsoluteFilePath('/Users/dev/test.txt')).toBe(true);
        expect(isAbsoluteFilePath('/etc/hosts')).toBe(true);
        expect(isAbsoluteFilePath('/a')).toBe(true);
        expect(isAbsoluteFilePath('/Users/dev/projects/notes/wiki/index.md')).toBe(true);
        expect(isAbsoluteFilePath('/path/with-dashes_and.dots/file.tsx')).toBe(true);
    });

    it('accepts home-relative (~/) paths', () => {
        expect(isAbsoluteFilePath('~/projects/acme')).toBe(true);
        expect(isAbsoluteFilePath('~/.zshrc')).toBe(true);
        expect(isAbsoluteFilePath('~/a')).toBe(true);
    });

    it('trims surrounding whitespace before matching', () => {
        expect(isAbsoluteFilePath('  /tmp/file  ')).toBe(true);
    });

    it('rejects relative paths and bare tokens', () => {
        expect(isAbsoluteFilePath('src/index.ts')).toBe(false);
        expect(isAbsoluteFilePath('./relative')).toBe(false);
        expect(isAbsoluteFilePath('../up')).toBe(false);
        expect(isAbsoluteFilePath('README.md')).toBe(false);
        expect(isAbsoluteFilePath('~')).toBe(false);
        expect(isAbsoluteFilePath('~notaslash')).toBe(false);
    });

    it('rejects URLs and protocol-relative strings', () => {
        expect(isAbsoluteFilePath('https://example.com/path')).toBe(false);
        expect(isAbsoluteFilePath('file:///Users/x')).toBe(false);
        expect(isAbsoluteFilePath('//cdn.example.com/a.js')).toBe(false);
    });

    it('rejects strings with internal whitespace', () => {
        expect(isAbsoluteFilePath('/ or the other')).toBe(false);
        expect(isAbsoluteFilePath('/path with space')).toBe(false);
        expect(isAbsoluteFilePath('npm install')).toBe(false);
    });

    it('rejects empty and separator-only input', () => {
        expect(isAbsoluteFilePath('')).toBe(false);
        expect(isAbsoluteFilePath('/')).toBe(false);
        expect(isAbsoluteFilePath('   ')).toBe(false);
    });
});
