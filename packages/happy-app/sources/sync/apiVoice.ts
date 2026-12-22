import { z } from 'zod';
import {
    VoiceConversationResponseSchema,
    VoiceUsageResponseSchema,
    ThinkResponseSchema,
    type VoiceConversationResponse,
    type VoiceUsageResponse,
    type ThinkRequest,
    type ThinkResponse,
} from '@slopus/happy-wire';
import { AuthCredentials } from '@/auth/tokenStorage';
import { getServerUrl } from './serverConfig';
import { getHappyClientId } from './apiSocket';
import { config } from '@/config';

export type { VoiceConversationResponse, VoiceUsageResponse };

const RealtimeClientSecretSchema = z.object({
    value: z.string(),
    model: z.string(),
    voice: z.string(),
    expiresAt: z.number().optional(),
});

export type RealtimeClientSecret = z.infer<typeof RealtimeClientSecretSchema>;

export async function fetchRealtimeClientSecret(
    credentials: AuthCredentials
): Promise<RealtimeClientSecret> {
    const serverUrl = getServerUrl();

    const response = await fetch(`${serverUrl}/v1/voice/realtime/client-secret`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${credentials.token}`,
            'Content-Type': 'application/json',
            'X-Happy-Client': getHappyClientId(),
        },
        body: JSON.stringify({}),
    });

    if (!response.ok) {
        throw new Error(`Realtime client secret request failed: ${response.status}`);
    }

    return RealtimeClientSecretSchema.parse(await response.json());
}

export async function fetchVoiceCredentials(
    credentials: AuthCredentials,
    sessionId: string
): Promise<VoiceConversationResponse> {
    const serverUrl = getServerUrl();

    const agentId = config.elevenLabsAgentId;

    if (!agentId) {
        throw new Error('Agent ID not configured');
    }

    const response = await fetch(`${serverUrl}/v1/voice/conversations`, {
        method: 'POST',
        headers: {
            'Authorization': `Bearer ${credentials.token}`,
            'Content-Type': 'application/json',
            'X-Happy-Client': getHappyClientId(),
        },
        body: JSON.stringify({
            agentId
        })
    });

    if (!response.ok) {
        throw new Error(`Voice token request failed: ${response.status}`);
    }

    return VoiceConversationResponseSchema.parse(await response.json());
}

export async function fetchThink(
    credentials: AuthCredentials,
    body: ThinkRequest,
): Promise<ThinkResponse> {
    const serverUrl = getServerUrl();
    try {
        const response = await fetch(`${serverUrl}/v1/voice/think`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${credentials.token}`,
                'Content-Type': 'application/json',
                'X-Happy-Client': getHappyClientId(),
            },
            body: JSON.stringify(body),
        });
        if (!response.ok) {
            return { ok: false, error: 'Thinking is not available right now — answer from what you know.' };
        }
        return ThinkResponseSchema.parse(await response.json());
    } catch {
        return { ok: false, error: 'Thinking is not reachable right now — answer from what you know.' };
    }
}

export async function fetchVoiceUsage(
    credentials: AuthCredentials
): Promise<VoiceUsageResponse> {
    const serverUrl = getServerUrl();

    const response = await fetch(`${serverUrl}/v1/voice/usage`, {
        method: 'GET',
        headers: {
            'Authorization': `Bearer ${credentials.token}`,
            'X-Happy-Client': getHappyClientId(),
        },
    });

    if (!response.ok) {
        throw new Error(`Voice usage request failed: ${response.status}`);
    }

    return VoiceUsageResponseSchema.parse(await response.json());
}
