import { describe, expect, it, vi } from 'vitest';

const { sessions } = vi.hoisted(() => ({ sessions: {
    claude: { metadata: { flavor: 'claude', slashCommands: ['login', 'logout'] } },
    codex: { metadata: { flavor: 'codex', slashCommands: ['login'] } },
} }));
vi.mock('./storage', () => ({ storage: { getState: () => ({ sessions }) } }));
import { searchCommands } from './suggestionCommands';

describe('chat subscription login command discovery', () => {
    it('offers the app login exactly once for Claude', async () => {
        const commands = await searchCommands('claude', 'login');
        expect(commands.filter((command) => command.command === 'login')).toEqual([
            { command: 'login', description: 'Connect a Claude subscription securely in this chat' },
        ]);
    });
    it('does not advertise Claude login in other providers', async () => {
        const commands = await searchCommands('codex', 'login');
        expect(commands.some((command) => command.command === 'login')).toBe(false);
    });
});
