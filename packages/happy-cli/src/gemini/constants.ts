/**
 * Gemini Constants
 * 
 * Centralized constants for Gemini integration including environment variable names
 * and default values.
 */

import { TITLE_AND_OUTCOME_INSTRUCTION } from '@/claude/utils/chatTitle';
import { trimIdent } from '@/utils/trimIdent';

/** Environment variable name for Gemini API key */
export const GEMINI_API_KEY_ENV = 'GEMINI_API_KEY';

/** Environment variable name for Google API key (alternative) */
export const GOOGLE_API_KEY_ENV = 'GOOGLE_API_KEY';

/** Environment variable name for Gemini model selection */
export const GEMINI_MODEL_ENV = 'GEMINI_MODEL';

/** Default Gemini model */
export const DEFAULT_GEMINI_MODEL = 'gemini-2.5-pro';

/**
 * Instruction for changing chat title
 * Used in system prompts to instruct agents to call change_title function
 */
export const CHANGE_TITLE_INSTRUCTION = trimIdent(
  TITLE_AND_OUTCOME_INSTRUCTION.replace(/change_title/g, 'functions.happy__change_title').replace(/update_digest/g, 'functions.happy__update_digest')
);

export const AGENT_CARD_INSTRUCTION = trimIdent(
  `You are a persistent agent with a card that outlives this session. On your very first reply, you must ALSO call functions.happy__update_charter exactly once to record your charter - one or two sentences naming what this session is about and what you own. Do this even for a tiny task (a one-line charter is fine); never skip it. Before you go quiet - finishing the task, a checkpoint, or the session winding down - call functions.happy__update_digest to write the state of your work (what you own / what you did / open threads). These populate your card so a future revival of you, and search, know who you are. The human will not ask - do it unprompted.`
);

