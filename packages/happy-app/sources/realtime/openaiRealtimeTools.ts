import { voiceLog } from './voiceLog';
import { realtimeClientTools } from './realtimeClientTools';
import { FAVORITE_SKILLS } from '@/components/skillPills';

const FEATURED_SKILL_NAMES = FAVORITE_SKILLS.map((skill) => skill.key).join(', ');

export const OPENAI_REALTIME_TOOLS = [
    {
        type: 'function' as const,
        name: 'sendMessageToSession',
        description:
            "Send a text message to a specific Claude Code session. Only call once the user has fully formulated their request — this can take a while to return.",
        parameters: {
            type: 'object',
            properties: {
                sessionId: { type: 'string', description: 'Target session id.' },
                message: { type: 'string', description: 'The message to send to the coding agent.' },
            },
            required: ['sessionId', 'message'],
        },
    },
    {
        type: 'function' as const,
        name: 'processPermissionRequest',
        description:
            "Approve or deny a pending permission request the coding agent raised. Never decide on your own — wait for the user to say allow or deny.",
        parameters: {
            type: 'object',
            properties: {
                requestId: { type: 'string', description: 'The id of the permission request.' },
                decision: { type: 'string', enum: ['allow', 'deny'], description: 'allow or deny.' },
            },
            required: ['requestId', 'decision'],
        },
    },
    {
        type: 'function' as const,
        name: 'describeWorkspace',
        description:
            "Everything on screen: tabs, panes, which agent is where, and status. Instant and free — call before acting on anything you are not certain of.",
        parameters: { type: 'object', properties: {}, required: [] },
    },
    {
        type: 'function' as const,
        name: 'readPaneChat',
        description:
            "The recent conversation in a pane. Use it to see what an agent has been saying before you relay or summarise. Omit tab/pane for the active tab and focused pane.",
        parameters: {
            type: 'object',
            properties: {
                tab: { type: 'integer', description: 'Tab number (sidebar position). Optional.' },
                pane: { type: 'integer', description: 'Pane number (top-right badge). Optional.' },
                limit: { type: 'integer', description: 'Max messages to read. Optional.' },
            },
            required: [],
        },
    },
    {
        type: 'function' as const,
        name: 'sendToPane',
        description:
            "Send a message to the agent in a pane. Omit tab/pane for the active tab and focused pane.",
        parameters: {
            type: 'object',
            properties: {
                message: { type: 'string', description: 'The message to send.' },
                tab: { type: 'integer', description: 'Tab number. Optional.' },
                pane: { type: 'integer', description: 'Pane number. Optional.' },
            },
            withSkills: { type: 'array', items: { type: 'string' }, description: `Featured skills to arm BEFORE this message sends (${FEATURED_SKILL_NAMES}) - atomic arm+send` },
                required: ['message'],
        },
    },
    {
        type: 'function' as const,
        name: 'stopAgent',
        description: "STOP/interrupt a running agent's current work WITHOUT closing anything — the pane and conversation stay. Use for 'stop/abort/interrupt that agent'. Only closePane/closeTab actually remove things.",
        parameters: {
            type: 'object',
            properties: {
                tab: { type: 'number' },
                pane: { type: 'number' },
            },
            required: [],
        },
    },
    {
        type: 'function' as const,
        name: 'listSkills',
        description: `List the featured skills (${FEATURED_SKILL_NAMES}) and whether each is armed for a pane. Defaults to the focused pane.`,
        parameters: {
            type: 'object',
            properties: {
                tab: { type: 'number', description: 'Tab number as shown in the sidebar' },
                pane: { type: 'number', description: 'Pane number as shown in its badge' },
            },
            required: [],
        },
    },
    {
        type: 'function' as const,
        name: 'setSkill',
        description: `Arm or disarm a featured skill pill (${FEATURED_SKILL_NAMES}) for a pane's next messages. The user SEES the pill flip. Defaults to the focused pane.`,
        parameters: {
            type: 'object',
            properties: {
                skill: { type: 'string', description: FEATURED_SKILL_NAMES },
                on: { type: 'boolean', description: 'true to arm, false to disarm' },
                tab: { type: 'number' },
                pane: { type: 'number' },
            },
            required: ['skill', 'on'],
        },
    },
    {
        type: 'function' as const,
        name: 'startAgent',
        description:
            "Start a new coding agent in a project. Use a project name from the system prompt. Omit tab to give it its own tab.",
        parameters: {
            type: 'object',
            properties: {
                project: { type: 'string', description: 'Project to start the agent in .' },
                tab: { type: 'integer', description: 'Tab number to open it in. Optional.' },
            },
            provider: { type: 'string', description: 'claude (default), codex, kimi, gemini, openclaw, agy' },
                model: { type: 'string', description: 'Optional model, e.g. claude-opus-5, kimi-k2.5' },
                required: ['project'],
        },
    },
    {
        type: 'function' as const,
        name: 'splitPane',
        description: 'Split a pane. direction is "right" or "down". Omit tab/pane for the active tab and focused pane.',
        parameters: {
            type: 'object',
            properties: {
                direction: { type: 'string', enum: ['right', 'down'], description: 'right or down.' },
                tab: { type: 'integer', description: 'Tab number. Optional.' },
                pane: { type: 'integer', description: 'Pane number. Optional.' },
            },
            required: ['direction'],
        },
    },
    {
        type: 'function' as const,
        name: 'switchToTab',
        description: 'Switch to a tab by its sidebar position.',
        parameters: {
            type: 'object',
            properties: { tab: { type: 'integer', description: 'Tab number.' } },
            required: ['tab'],
        },
    },
    {
        type: 'function' as const,
        name: 'focusPane',
        description: 'Focus a pane by its badge number. Omit tab for the active tab.',
        parameters: {
            type: 'object',
            properties: {
                pane: { type: 'integer', description: 'Pane number.' },
                tab: { type: 'integer', description: 'Tab number. Optional.' },
            },
            required: ['pane'],
        },
    },
    {
        type: 'function' as const,
        name: 'renameTab',
        description: 'Rename a tab.',
        parameters: {
            type: 'object',
            properties: {
                tab: { type: 'integer', description: 'Tab number.' },
                name: { type: 'string', description: 'New tab name.' },
            },
            required: ['tab', 'name'],
        },
    },
    {
        type: 'function' as const,
        name: 'closePane',
        description:
            "Close a pane. DESTRUCTIVE — this STOPS the agent in it. Confirm with the user first unless they were unambiguous. Omit tab/pane for the active tab and focused pane.",
        parameters: {
            type: 'object',
            properties: {
                tab: { type: 'integer', description: 'Tab number. Optional.' },
                pane: { type: 'integer', description: 'Pane number. Optional.' },
            },
            required: [],
        },
    },
    {
        type: 'function' as const,
        name: 'closeTab',
        description:
            "Close a tab. DESTRUCTIVE — this STOPS every agent in that tab. Confirm with the user first unless they were unambiguous.",
        parameters: {
            type: 'object',
            properties: { tab: { type: 'integer', description: 'Tab number.' } },
            required: ['tab'],
        },
    },
    {
        type: 'function' as const,
        name: 'listLoops',
        description:
            "The managed loops re-prompting agents on a schedule. Omit tab/pane to list every loop running; give them to list one pane's. Each loop has a name, next-fire time and state (armed/paused/exhausted).",
        parameters: {
            type: 'object',
            properties: {
                tab: { type: 'integer', description: 'Tab number. Optional.' },
                pane: { type: 'integer', description: 'Pane number. Optional.' },
            },
            required: [],
        },
    },
    {
        type: 'function' as const,
        name: 'pauseLoop',
        description:
            "Pause a loop so it stops firing until resumed. Address it by the pane it runs on (omit tab/pane for the active tab and focused pane) plus its name if the pane has more than one loop.",
        parameters: {
            type: 'object',
            properties: {
                name: { type: 'string', description: "The loop's name. Optional if the pane has one loop." },
                tab: { type: 'integer', description: 'Tab number. Optional.' },
                pane: { type: 'integer', description: 'Pane number. Optional.' },
            },
            required: [],
        },
    },
    {
        type: 'function' as const,
        name: 'resumeLoop',
        description:
            "Resume a paused loop so it starts firing again. Address it by pane (omit tab/pane for the active tab and focused pane) plus its name if the pane has more than one loop.",
        parameters: {
            type: 'object',
            properties: {
                name: { type: 'string', description: "The loop's name. Optional if the pane has one loop." },
                tab: { type: 'integer', description: 'Tab number. Optional.' },
                pane: { type: 'integer', description: 'Pane number. Optional.' },
            },
            required: [],
        },
    },
    {
        type: 'function' as const,
        name: 'cancelLoop',
        description:
            "Cancel a loop for good — it stops firing and leaves the list. DESTRUCTIVE; confirm with the user first unless they were unambiguous. Address it by pane (omit tab/pane for the active tab and focused pane) plus its name if the pane has more than one loop.",
        parameters: {
            type: 'object',
            properties: {
                name: { type: 'string', description: "The loop's name. Optional if the pane has one loop." },
                tab: { type: 'integer', description: 'Tab number. Optional.' },
                pane: { type: 'integer', description: 'Pane number. Optional.' },
            },
            required: [],
        },
    },
    {
        type: 'function' as const,
        name: 'findAgents',
        description:
            "Search the persistent-agent roster — every agent that ever ran, alive or archived, findable by a word from its name, charter or digest. Returns each agent's name, CHARTER (what it owns), state, provider, project and whether its session is live. Two uses: it is your memory of agents that are NOT on screen, so call it before reviving one; and it is how you find the right agent for a request BY WHAT IT OWNS — search the topic ('relationships', 'releases') and read the charters, rather than guessing from pane titles.",
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'A word from the agent name, charter or what it works on. Omit to list all.' },
            },
            required: [],
        },
    },
    {
        type: 'function' as const,
        name: 'reviveAgent',
        description:
            "Bring a persistent agent back to life from its card — the SAME agent, with its memory, not a fresh one. Address it by name (as findAgents returns it). Keeping its own provider is a warm resume; naming a different provider reborns it with its charter + digest injected. The revived session opens as a pane.",
        parameters: {
            type: 'object',
            properties: {
                name: { type: 'string', description: "The agent's name. Optional if you pass cardId." },
                cardId: { type: 'string', description: "The agent's card id. Optional if you pass name." },
                provider: { type: 'string', enum: ['claude', 'codex'], description: "Provider to resume as. Omit to keep the agent's own (warm resume)." },
            },
            required: [],
        },
    },
    {
        type: 'function' as const,
        name: 'archiveAgent',
        description:
            "Archive an agent — stop its running process but KEEP its card, so it stays findable and one tap from alive. Address it by name. Not destructive: revive brings it right back.",
        parameters: {
            type: 'object',
            properties: {
                name: { type: 'string', description: "The agent's name. Optional if you pass cardId." },
                cardId: { type: 'string', description: "The agent's card id. Optional if you pass name." },
            },
            required: [],
        },
    },
    {
        type: 'function' as const,
        name: 'wikiSearch',
        description:
            "Search an agent's WIKI — the notes it has written down, which is where the answer to a question about people, decisions or history actually lives. This is how you ANSWER something yourself instead of messaging a pane and waiting. Returns short snippets with the file each came from; call wikiRead on a file when a snippet is not enough. Omit `agent` for the focused pane's agent.",
        parameters: {
            type: 'object',
            properties: {
                query: { type: 'string', description: 'Word or phrase to search for. At least two characters.' },
                agent: { type: 'string', description: "Agent name whose wiki to search. Optional — defaults to the focused pane's agent." },
            },
            required: ['query'],
        },
    },
    {
        type: 'function' as const,
        name: 'wikiRead',
        description:
            "Read one page of an agent's wiki by its path, as wikiSearch or wikiList reported it. Long pages come back cut short and say so — do not claim you read the whole thing when the result says it is truncated. Omit `agent` for the focused pane's agent.",
        parameters: {
            type: 'object',
            properties: {
                path: { type: 'string', description: 'File path relative to the wiki root, e.g. design.md.' },
                agent: { type: 'string', description: "Agent name whose wiki to read. Optional — defaults to the focused pane's agent." },
            },
            required: ['path'],
        },
    },
    {
        type: 'function' as const,
        name: 'wikiList',
        description:
            "List the pages in an agent's wiki. Use it to find out what an agent knows about; prefer wikiSearch when you already know what you are looking for. Omit `agent` for the focused pane's agent.",
        parameters: {
            type: 'object',
            properties: {
                agent: { type: 'string', description: "Agent name whose wiki to list. Optional — defaults to the focused pane's agent." },
            },
            required: [],
        },
    },
    {
        type: 'function' as const,
        name: 'think',
        description:
            "Think something through properly — takes two to four seconds, so say something like 'let me think' rather than going silent. Use it for judgement calls, weighing two options, working out numbers, drafting wording, and turning something long into something short enough to say. Reach for it instead of guessing; it is far quicker than asking an agent. IT CANNOT HEAR THIS CONVERSATION, cannot look anything up and cannot do anything — so a vague question gets a vague answer. Write the question so it stands completely on its own, and put every fact it needs in `context`. If those facts are in a wiki, call wikiSearch or wikiRead FIRST and pass what you found: reasoning over nothing produces confident nonsense.",
        parameters: {
            type: 'object',
            properties: {
                question: { type: 'string', description: 'The question, fully self-contained. It cannot hear the call.' },
                context: { type: 'string', description: 'Every fact it needs: what the user said, what you read in the wiki or a pane. Without this it is guessing.' },
            },
            required: ['question'],
        },
    },
    {
        type: 'function' as const,
        name: 'skip_turn',
        description:
            "Call this and say nothing when the speaker is clearly talking to another person in the room, not to you.",
        parameters: { type: 'object', properties: {}, required: [] },
    },
];

export const SILENT_TOOLS = new Set(['skip_turn']);

export async function dispatchRealtimeTool(name: string, args: unknown): Promise<string> {
    const startedAt = Date.now();
    if (name === 'skip_turn') {
        voiceLog.tool('skip_turn', args, 'ok', 0);
        return 'ok';
    }
    const fn = (realtimeClientTools as Record<string, (p: unknown) => unknown | Promise<unknown>>)[name];
    if (typeof fn !== 'function') {
        voiceLog.tool(name, args, `error (unknown tool: ${name})`, Date.now() - startedAt);
        return `error (unknown tool: ${name})`;
    }
    try {
        const result = await fn(args);
        const out = typeof result === 'string' ? result : JSON.stringify(result);
        voiceLog.tool(name, args, out, Date.now() - startedAt);
        return out;
    } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        voiceLog.tool(name, args, `error (${name} failed: ${message})`, Date.now() - startedAt);
        return `error (${name} failed: ${message})`;
    }
}
