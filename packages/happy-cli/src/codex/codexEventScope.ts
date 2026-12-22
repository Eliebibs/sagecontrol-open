export function hasCodexSubagentReference(message: Record<string, unknown>): boolean {
    return ['subagent', 'parent_call_id', 'parentCallId', 'agent_thread_id', 'agentThreadId']
        .some((key) => typeof message[key] === 'string' && (message[key] as string).length > 0);
}

export function isCodexParentThreadEvent(
    message: Record<string, unknown> | null | undefined,
    threadId: string | null,
): boolean {
    if (!message) return true;
    if (hasCodexSubagentReference(message)) return false;
    const eventThread = message.threadId ?? message.thread_id ?? message.conversationId;
    return !threadId || typeof eventThread !== 'string' || eventThread === threadId;
}
