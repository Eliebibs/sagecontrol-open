import { describe, it, expect } from 'vitest';
import { isCuratedMcpSession } from './curatedMcp';

describe('isCuratedMcpSession', () => {
    it('is OFF by default (flag unset)', () => {
        expect(isCuratedMcpSession({})).toBe(false);
    });

    it('is ON only for the exact opt-in value "1"', () => {
        expect(isCuratedMcpSession({ HAPPY_CURATED_MCP: '1' })).toBe(true);
    });

    it('treats any other value as OFF (no accidental enable)', () => {
        for (const v of ['0', 'true', 'yes', '', 'on']) {
            expect(isCuratedMcpSession({ HAPPY_CURATED_MCP: v })).toBe(false);
        }
    });
});
