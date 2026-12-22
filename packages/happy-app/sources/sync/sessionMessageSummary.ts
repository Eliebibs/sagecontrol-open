export type SessionMessageSummary = Readonly<{
    hasMessages: boolean;
    isLoaded: boolean;
}>;

type SummarizableSessionMessages = Readonly<{
    messages: readonly unknown[];
    isLoaded: boolean;
}>;

export function summarizeSessionMessages(
    session: SummarizableSessionMessages | undefined,
): SessionMessageSummary {
    return {
        hasMessages: (session?.messages.length ?? 0) > 0,
        isLoaded: session?.isLoaded ?? false,
    };
}
