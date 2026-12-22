import { describe, expect, it } from 'vitest';

import { projectTitle } from './tabProjectLabel';

const HOME = '/Users/dev';

describe('projectTitle', () => {
    it('names a single-repo tab after the repo', () => {
        expect(projectTitle([{ path: '/Users/dev/repos/sageControl', homeDir: HOME }]))
            .toBe('sageControl');
    });

    it('joins distinct repos with a middot', () => {
        expect(projectTitle([
            { path: '/Users/dev/repos/sageControl', homeDir: HOME },
            { path: '/Users/dev/repos/acme', homeDir: HOME },
        ])).toBe('sageControl · acme');
    });

    it('collapses panes that share a repo', () => {
        expect(projectTitle([
            { path: '/Users/dev/repos/sageControl', homeDir: HOME },
            { path: '/Users/dev/repos/sageControl', homeDir: HOME },
        ])).toBe('sageControl');
    });

    it('collapses two worktrees of the same repo — the title is glanced at, not searched', () => {
        expect(projectTitle([
            { path: '/Users/dev/alpha/acme', homeDir: HOME },
            { path: '/Users/dev/beta/acme', homeDir: HOME },
        ])).toBe('acme');
    });

    it('keeps pane order', () => {
        expect(projectTitle([
            { path: '/Users/dev/repos/acme', homeDir: HOME },
            { path: '/Users/dev/repos/sageControl', homeDir: HOME },
        ])).toBe('acme · sageControl');
    });

    it('counts the overflow past three repos rather than truncating mid-word', () => {
        expect(projectTitle([
            { path: '/a/one' }, { path: '/a/two' }, { path: '/a/three' },
            { path: '/a/four' }, { path: '/a/five' },
        ])).toBe('one · two · three +2');
    });

    it('widens a generic basename so the tab does not read "project"', () => {
        expect(projectTitle([{ path: '/Users/dev/brisk-desert/project', homeDir: HOME }]))
            .toBe('brisk-desert/project');
    });

    it('returns empty when no pane has a path yet', () => {
        expect(projectTitle([])).toBe('');
        expect(projectTitle([{ path: undefined }, { path: null }, { path: '  ' }])).toBe('');
    });

    it('skips pathless panes (a browser pane) but still names the rest', () => {
        expect(projectTitle([
            { path: undefined },
            { path: '/Users/dev/repos/sageControl', homeDir: HOME },
        ])).toBe('sageControl');
    });
});
