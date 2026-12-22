import type { SDKAssistantMessage, SDKMessage } from '../sdk';

export function getAskUserQuestionToolCallIds(message: SDKMessage): string[] {
    if (message.type !== 'assistant') {
        return [];
    }

    const assistantMessage = message as SDKAssistantMessage;
    const content = assistantMessage.message.content;
    if (!Array.isArray(content)) {
        return [];
    }

    const ids: string[] = [];
    for (const block of content) {
        if (block.type === 'tool_use' && block.name === 'AskUserQuestion' && typeof block.id === 'string' && block.id.length > 0) {
            ids.push(block.id);
        }
    }
    return ids;
}

export const QUESTION_BODY_ENABLED = true;

export const QUESTION_BODY_MAX = 110;

export function getAskUserQuestionBody(message: SDKMessage, toolCallId: string): string | null {
    if (!QUESTION_BODY_ENABLED || message.type !== 'assistant') {
        return null;
    }
    const content = (message as SDKAssistantMessage).message.content;
    if (!Array.isArray(content)) {
        return null;
    }
    for (const block of content) {
        if (block.type !== 'tool_use' || block.name !== 'AskUserQuestion' || block.id !== toolCallId) {
            continue;
        }
        const input = block.input as { questions?: unknown } | undefined;
        const questions = Array.isArray(input?.questions) ? input.questions : null;
        const first = questions?.[0] as { question?: unknown; header?: unknown } | undefined;
        if (!first) {
            return null;
        }
        const header = clean(first.header);
        const question = clean(first.question);
        const joined = header && question ? `${header}: ${question}` : question || header;
        if (!joined) {
            return null;
        }
        return joined.length > QUESTION_BODY_MAX
            ? `${joined.slice(0, QUESTION_BODY_MAX)}\u2026`
            : joined;
    }
    return null;
}

function clean(value: unknown): string {
    if (typeof value !== 'string') {
        return '';
    }
    return value
        .replace(/\u001b\[[0-9;]*[A-Za-z]/g, '')
        .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
        .replace(/\s+/g, ' ')
        .trim();
}
