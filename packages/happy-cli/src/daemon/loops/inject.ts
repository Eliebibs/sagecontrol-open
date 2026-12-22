import axios from 'axios';
import { randomUUID } from 'node:crypto';
import { configuration } from '@/configuration';
import { encrypt, encodeBase64 } from '@/api/encryption';
import { logger } from '@/ui/logger';
import { AGENT_PROMPT } from '@slopus/happy-wire';

export type SessionEncryption = {
  encryptionKey: Uint8Array;
  encryptionVariant: 'legacy' | 'dataKey';
};

export async function injectUserMessage(opts: {
  sessionId: string;
  prompt: string;
  encryption: SessionEncryption;
  token: string;
  sentFrom: string;
}): Promise<void> {
  const { sessionId, prompt, encryption, token, sentFrom } = opts;

  const body = {
    role: 'user' as const,
    content: { type: 'text' as const, text: prompt },
    meta: { sentFrom, appendSystemPrompt: AGENT_PROMPT },
  };

  const encrypted = encodeBase64(
    encrypt(encryption.encryptionKey, encryption.encryptionVariant, body),
  );

  const url = `${configuration.serverUrl}/v3/sessions/${encodeURIComponent(sessionId)}/messages`;
  const response = await axios.post(
    url,
    { messages: [{ content: encrypted, localId: randomUUID() }] },
    {
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      timeout: 15_000,
    },
  );

  if (response.status < 200 || response.status >= 300) {
    throw new Error(`inject failed: HTTP ${response.status}`);
  }
  logger.debug(`[INJECT] Delivered ${sentFrom} prompt into session ${sessionId}`);
}
