import { countContextTokens } from './token-budget';
import { describe, expect, it, vi } from 'vitest';
import type { AgentCard } from '@slopus/happy-wire';
import { prepareContext, splitUtf8, summaryChunks } from './prepare-context';

const card = { name: 'Billing', charter: 'Own billing migration', digest: 'Keep tax IDs; webhook retry still pending', wiki: { path: '/wiki' } } as unknown as AgentCard;

describe('provider context preparation', () => {
    it('carries the entire history, charter, digest and tool evidence without a summarizer', async () => {
        const archive = Array.from({ length: 500 }, (_, seq) => JSON.stringify({ seq, role: seq % 2 ? 'assistant' : 'user', text: `message ${seq}`, toolResult: `result ${seq}` })).join('\n');
        const summarize = vi.fn();
        const result = await prepareContext({ archive, archivePath: '/archive.jsonl', card, summarize });
        expect(result.context).toContain(archive);
        expect(result.context).toContain(card.charter);
        expect(result.context).toContain(card.digest);
        expect(result.compacted).toBe(false);
        expect(summarize).not.toHaveBeenCalled();
    });

    it('covers every byte of older history during compaction and retains the recent tail', async () => {
        const archive = 'ORIGINAL REQUIREMENT\n' + 'historical tool result\n'.repeat(8000) + 'LATEST USER CORRECTION';
        const prompts: string[] = [];
        const result = await prepareContext({ archive, archivePath: '/archive.jsonl', card, tokenBudget: 20000,
            summarize: async (prompt) => { prompts.push(prompt); return JSON.stringify({ summary: 'Original requirement; all tool results recorded; pending correction' }); },
        });
        const processed = prompts.map((p) => p.split('Next history chunk (may split a large event):\n')[1]).join('');
        const recent = result.context.split('<RECENT_EVENTS>\n')[1].split('\n</RECENT_EVENTS>')[0];
        expect(processed + recent).toBe(archive);
        expect(countContextTokens(result.context)).toBeLessThanOrEqual(20000);
        expect(result.compacted).toBe(true);
    });

    it('reduces segment summaries again only when their combined context exceeds the budget', async () => {
        const prompts: string[] = [];
        const archive = 'historical tool result\n'.repeat(22000);
        const result = await prepareContext({ archive, archivePath: '/archive', card, tokenBudget: 8000,
            summarize: async (prompt) => {
                prompts.push(prompt);
                return JSON.stringify({ summary: 'Preserved requirement. ' + 'value '.repeat(3500) });
            },
        });
        expect(prompts.some((prompt) => prompt.includes('Chronological segment 1:'))).toBe(true);
        expect(countContextTokens(result.context)).toBeLessThanOrEqual(8000);
        expect(result.context).toContain('Preserved requirement');
    });

    it('fails closed when a required summary is missing or malformed', async () => {
        for (const response of [null, '{}', 'bad json', JSON.stringify({ summary: 'x'.repeat(25000) })]) {
            await expect(prepareContext({ archive: 'history entry value\n'.repeat(20000), tokenBudget: 20000, archivePath: '/archive', card, summarize: async () => response })).rejects.toThrow();
        }
    });

    it('uses larger token-bounded chunks without dropping or reordering bytes', () => {
        const history = 'Conversation with user requirements and historical tool evidence.\n'.repeat(9000);
        const chunks = summaryChunks(history);
        expect(chunks.join('')).toBe(history);
        expect(chunks.length).toBeLessThan(Math.ceil(Buffer.byteLength(history) / 48000));
        expect(chunks.every((chunk) => countContextTokens(chunk, 'claude') <= 60000)).toBe(true);
        const dense = '🌍漢字'.repeat(32000);
        const denseChunks = summaryChunks(dense);
        expect(denseChunks.join('')).toBe(dense);
        expect(denseChunks.every((chunk) => countContextTokens(chunk, 'claude') <= 60000)).toBe(true);
    });

    it('splits Unicode without data loss or exceeding byte budgets', () => {
        const text = 'hello🌍漢字'.repeat(200);
        const chunks = splitUtf8(text, 63);
        expect(chunks.join('')).toBe(text);
        expect(chunks.every((chunk) => Buffer.byteLength(chunk) <= 63)).toBe(true);
    });
});
