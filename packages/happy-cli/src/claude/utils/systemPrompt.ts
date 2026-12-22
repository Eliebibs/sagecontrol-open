import { providerContextInstructions } from '@/daemon/provider-switch/context';
import { TITLE_AND_OUTCOME_INSTRUCTION } from './chatTitle';
import { trimIdent } from "@/utils/trimIdent";
import { shouldIncludeCoAuthoredBy } from "./claudeSettings";

/**
 * Base system prompt shared across all configurations
 */
const BASE_SYSTEM_PROMPT = (() => trimIdent(`
    ${TITLE_AND_OUTCOME_INSTRUCTION}

    You are a persistent agent with a card that outlives this session. ALWAYS, on your very first reply in a new chat, you must ALSO call the tool "mcp__happy__update_charter" exactly once to record your charter - one or two sentences naming what this session is about and what you own. Do this even for a tiny task (a one-line charter is fine); never skip it. Then, before you go quiet - finishing the task, reaching a checkpoint, or the session winding down - call "mcp__happy__update_digest" to write the state of your work (what you own / what you did / open threads). These populate your card so a future revival of you, and search, know who you are. The human will not ask - do it unprompted.
`))();

/**
 * Co-authored-by credits to append when enabled
 */
const CO_AUTHORED_CREDITS = (() => trimIdent(`
    When making commit messages, instead of just giving co-credit to Claude, also give credit to Happy like so:

    <main commit message>

    Generated with [Claude Code](https://claude.ai/code)
    via [Happy](https://happy.engineering)

    Co-Authored-By: Claude <noreply@anthropic.com>
    Co-Authored-By: Happy <yesreply@happy.engineering>
`))();

/**
 * System prompt with conditional Co-Authored-By lines based on Claude's settings.json configuration.
 * Settings are read once on startup for performance.
 */
export const systemPrompt = (() => {
  const includeCoAuthored = shouldIncludeCoAuthoredBy();
  
  if (includeCoAuthored) {
    return [BASE_SYSTEM_PROMPT, CO_AUTHORED_CREDITS, providerContextInstructions()].filter(Boolean).join('\n\n');
  } else {
    return [BASE_SYSTEM_PROMPT, providerContextInstructions()].filter(Boolean).join("\n\n");
  }
})();