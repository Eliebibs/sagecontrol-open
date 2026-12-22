import { describe, expect, it } from 'vitest';
import {
    happyBrowserMcpToolNames,
    isHappyBrowserToolName,
    isHappyBrowserToolReference,
} from './happyMcpToolNames';

describe('Happy MCP tool name helpers', () => {
    it('exports MCP-qualified sageBrowser tool names', () => {
        expect(happyBrowserMcpToolNames()[0]).toBe('mcp__happy__sage_browser_open');
        expect(happyBrowserMcpToolNames()).toContain('mcp__happy__sage_browser_open');
        expect(happyBrowserMcpToolNames()).toContain('mcp__happy__browser_open');
        expect(happyBrowserMcpToolNames()).toContain('mcp__happy__browser_snapshot');
    });

    it('recognizes browser tools across provider naming variants', () => {
        expect(isHappyBrowserToolName('sage_browser_open')).toBe(true);
        expect(isHappyBrowserToolName('happy__sage_browser_open')).toBe(true);
        expect(isHappyBrowserToolName('mcp__happy__sage_browser_open')).toBe(true);
        expect(isHappyBrowserToolName('browser_open')).toBe(true);
        expect(isHappyBrowserToolName('happy__browser_open')).toBe(true);
        expect(isHappyBrowserToolName('mcp__happy__browser_open')).toBe(true);
    });

    it('recognizes scoped provider call IDs for browser tools', () => {
        expect(isHappyBrowserToolReference('other', 'sage_browser_open-1765385846663')).toBe(true);
        expect(isHappyBrowserToolReference('other', 'thread-1:sage_browser_snapshot-1765385846663')).toBe(true);
        expect(isHappyBrowserToolReference('other', 'browser_open-1765385846663')).toBe(true);
        expect(isHappyBrowserToolReference('other', 'thread-1:browser_snapshot-1765385846663')).toBe(true);
    });

    it('does not match crafted browser substrings', () => {
        expect(isHappyBrowserToolName('sage_browser_open_and_run_shell')).toBe(false);
        expect(isHappyBrowserToolName('browser_open_and_run_shell')).toBe(false);
        expect(isHappyBrowserToolReference('other', 'x_browser_open_y')).toBe(false);
    });
});
