import type { Message } from '@/sync/typesMessage';

export const TRANSCRIPT_BUDGET_CHARS = 60_000;

function speaker(message: Message): 'You' | 'Assistant' | null {
    if (message.kind === 'user-text') return 'You';
    if (message.kind === 'agent-text') return 'Assistant';
    return null;
}

export function formatTranscript(
    messages: Message[],
    budget: number = TRANSCRIPT_BUDGET_CHARS,
): { text: string; included: number; dropped: number } {
    const lines: { who: string; text: string }[] = [];

    const ordered = [...messages].sort((a, b) => a.createdAt - b.createdAt);

    for (const message of ordered) {
        const who = speaker(message);
        if (!who) continue;
        const text = (message as { text?: string }).text?.trim();
        if (!text) continue;
        if (message.kind === 'agent-text' && message.isThinking) continue;
        lines.push({ who, text });
    }

    const kept: string[] = [];
    let used = 0;
    let dropped = 0;
    for (let i = lines.length - 1; i >= 0; i--) {
        const rendered = `${lines[i].who}: ${lines[i].text}`;
        if (used + rendered.length > budget && kept.length > 0) {
            dropped = i + 1;
            break;
        }
        used += rendered.length + 2;
        kept.unshift(rendered);
    }

    return { text: kept.join('\n\n'), included: kept.length, dropped };
}

export function buildHandoffPrompt(options: {
    transcript: string;
    dropped: number;
    fromAgent: string;
    directory: string;
}): string {
    const { transcript, dropped, fromAgent, directory } = options;

    const preamble = [
        `You are taking over this conversation from ${fromAgent}. Below is the transcript so far, in ${directory}.`,
        dropped > 0
            ? `The earliest ${dropped} message(s) are omitted for length; what follows is the most recent history.`
            : null,
        'Treat it as context you already have. Do not re-answer earlier questions and do not redo work that was already done — just continue from the end. Reply with a one-line acknowledgement of where things stand, then wait.',
    ].filter(Boolean).join(' ');

    return `${preamble}\n\n--- TRANSCRIPT ---\n${transcript}\n--- END TRANSCRIPT ---`;
}
