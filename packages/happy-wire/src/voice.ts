import * as z from 'zod';

export const VoiceConversationGrantedSchema = z.object({
    allowed: z.literal(true),
    conversationToken: z.string(),
    conversationId: z.string(),
    agentId: z.string(),
    elevenUserId: z.string(),
    usedSeconds: z.number(),
    limitSeconds: z.number(),
});

export const VoiceConversationDeniedSchema = z.object({
    allowed: z.literal(false),
    reason: z.enum(['voice_hard_limit_reached', 'subscription_required', 'voice_conversation_limit_reached']),
    usedSeconds: z.number(),
    limitSeconds: z.number(),
    agentId: z.string(),
});

export const VoiceConversationResponseSchema = z.discriminatedUnion('allowed', [
    VoiceConversationGrantedSchema,
    VoiceConversationDeniedSchema,
]);

export type VoiceConversationResponse = z.infer<typeof VoiceConversationResponseSchema>;

export const VoiceUsageResponseSchema = z.object({
    usedSeconds: z.number(),
    limitSeconds: z.number(),
    conversationCount: z.number(),
    conversationLimit: z.number(),
    elevenUserId: z.string(),
});

export type VoiceUsageResponse = z.infer<typeof VoiceUsageResponseSchema>;

export const THINK_QUESTION_MAX_CHARS = 4000;
export const THINK_CONTEXT_MAX_CHARS = 24000;
export const THINK_MAX_TOKENS = 400;

export const ThinkRequestSchema = z.object({
    question: z.string().min(1).max(THINK_QUESTION_MAX_CHARS),
    context: z.string().max(THINK_CONTEXT_MAX_CHARS).optional(),
});
export type ThinkRequest = z.infer<typeof ThinkRequestSchema>;

export const ThinkResponseSchema = z.object({
    ok: z.boolean(),
    answer: z.string().optional(),
    error: z.string().optional(),
    elapsedMs: z.number().optional(),
});
export type ThinkResponse = z.infer<typeof ThinkResponseSchema>;
