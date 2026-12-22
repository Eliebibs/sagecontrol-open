import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import axios from 'axios';
import { readPersistedSessions, readCredentials, type PersistedSession } from '@/persistence';
import { decodeBase64, decrypt } from '@/api/encryption';
import { getProjectPath } from '@/claude/utils/path';
import { configuration } from '@/configuration';
import { logger } from '@/ui/logger';

export type CharterTranscriptInput = {
  firstUserPrompt: string;
  tail: string;
  messageCount: number;
};

const DEFAULT_TAIL_BYTES = 12_000;

function cleanText(raw: string): string {
  return raw
    .replace(/<system-reminder>[\s\S]*?<\/system-reminder>/g, ' ')
    .replace(/\[Current date\/time:[^\]]*\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function messageText(message: { role?: string; content?: unknown }): string {
  const content = message?.content;
  if (typeof content === 'string') return cleanText(content);
  if (Array.isArray(content)) {
    const texts = content
      .filter((b): b is { type: string; text: string } =>
        !!b && typeof b === 'object' && (b as { type?: string }).type === 'text' && typeof (b as { text?: unknown }).text === 'string')
      .map((b) => b.text);
    return cleanText(texts.join('\n'));
  }
  return '';
}

function isCommandWrapper(text: string): boolean {
  return text.startsWith('<command-name>') || text.startsWith('<local-command');
}

export function extractCharterInput(
  jsonl: string,
  opts: { tailBytes?: number } = {},
): CharterTranscriptInput | null {
  const tailBytes = opts.tailBytes ?? DEFAULT_TAIL_BYTES;
  let firstUserPrompt = '';
  const parts: string[] = [];
  let messageCount = 0;

  for (const lineRaw of jsonl.split('\n')) {
    const line = lineRaw.trim();
    if (!line) continue;
    let parsed: { type?: string; isMeta?: boolean; message?: { role?: string; content?: unknown } };
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (parsed.isMeta) continue;
    if (parsed.type !== 'user' && parsed.type !== 'assistant') continue;
    const text = messageText(parsed.message ?? {});
    if (!text) continue;
    if (parsed.type === 'user' && isCommandWrapper(text)) continue;
    messageCount++;
    if (parsed.type === 'user' && !firstUserPrompt) firstUserPrompt = text;
    parts.push(`${parsed.type === 'user' ? 'USER' : 'AGENT'}: ${text}`);
  }

  if (messageCount === 0 || !firstUserPrompt) return null;

  let tail = parts.join('\n');
  if (tail.length > tailBytes) tail = tail.slice(tail.length - tailBytes);
  return { firstUserPrompt, tail, messageCount };
}

export function seedCharterFrom(firstUserPrompt: string): string {
  if (firstUserPrompt.length <= 200) return firstUserPrompt;
  return `${firstUserPrompt.slice(0, 199)}…`;
}

const claudeIdCache = new Map<string, string>();
let nextServerFetchAt = 0;
const SERVER_FETCH_THROTTLE_MS = 5 * 60_000;

async function refreshClaudeIdCache(persisted: Record<string, PersistedSession>): Promise<void> {
  const now = Date.now();
  if (now < nextServerFetchAt) return;
  nextServerFetchAt = now + SERVER_FETCH_THROTTLE_MS;
  const credentials = await readCredentials();
  if (!credentials) return;
  const response = await axios.get(`${configuration.serverUrl}/v1/sessions`, {
    headers: {
      Authorization: `Bearer ${credentials.token}`,
      'X-Happy-Client': `cli-charter-engine/${configuration.currentCliVersion}`,
    },
    timeout: 10_000,
  });
  const sessions = (response.data as { sessions?: Array<{ id: string; metadata: string }> }).sessions ?? [];
  for (const session of sessions) {
    const record = persisted[session.id];
    if (!record || claudeIdCache.has(session.id)) continue;
    try {
      const decrypted = decrypt(decodeBase64(record.encryptionKey), record.encryptionVariant, decodeBase64(session.metadata)) as { claudeSessionId?: string } | null;
      if (decrypted?.claudeSessionId) claudeIdCache.set(session.id, decrypted.claudeSessionId);
    } catch {
    }
  }
}

export async function readTranscriptForSession(sessionId: string): Promise<{ input: CharterTranscriptInput; mtimeMs: number } | null> {
  try {
    const persisted = readPersistedSessions();
    const record = persisted[sessionId];
    const projectPath = record?.metadata?.path;
    if (!record || !projectPath) return null;
    let claudeSessionId = record.metadata?.claudeSessionId ?? claudeIdCache.get(sessionId);
    if (!claudeSessionId) {
      await refreshClaudeIdCache(persisted);
      claudeSessionId = claudeIdCache.get(sessionId);
    }
    if (!claudeSessionId) return null;
    const file = join(getProjectPath(projectPath), `${claudeSessionId}.jsonl`);
    if (!existsSync(file)) return null;
    const input = extractCharterInput(readFileSync(file, 'utf-8'));
    if (!input) return null;
    return { input, mtimeMs: statSync(file).mtimeMs };
  } catch (error) {
    logger.debug(`[CHARTER] readTranscriptForSession(${sessionId}) failed:`, error);
    return null;
  }
}
