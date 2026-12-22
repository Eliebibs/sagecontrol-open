export interface AskQuestionOption { label: string; description?: string }
export interface AskQuestion {
    question: string;
    header: string;
    options: AskQuestionOption[];
    multiSelect: boolean;
}

export function parseQuestions(input: unknown): AskQuestion[] {
    const qs = (input as { questions?: unknown } | null | undefined)?.questions;
    if (!Array.isArray(qs)) return [];
    return qs.filter((q): q is AskQuestion => !!q && typeof q === 'object'
        && typeof (q as AskQuestion).question === 'string' && Array.isArray((q as AskQuestion).options));
}

export type Selections = ReadonlyMap<number, ReadonlySet<number>>;

export function toggleSelection(prev: Selections, questionIndex: number, optionIndex: number, multi: boolean): Map<number, Set<number>> {
    const next = new Map<number, Set<number>>();
    prev.forEach((v, k) => next.set(k, new Set(v)));
    const cur = next.get(questionIndex) ?? new Set<number>();
    if (multi) {
        if (cur.has(optionIndex)) cur.delete(optionIndex); else cur.add(optionIndex);
        next.set(questionIndex, cur);
    } else {
        next.set(questionIndex, new Set([optionIndex]));
    }
    return next;
}

export type TypedAnswers = ReadonlyMap<number, string>;

function typed(texts: TypedAnswers | undefined, i: number): string {
    return texts?.get(i)?.trim() ?? '';
}

export function allAnswered(questions: AskQuestion[], selections: Selections, texts?: TypedAnswers): boolean {
    return questions.length > 0 && questions.every((_, i) => (selections.get(i)?.size ?? 0) > 0 || typed(texts, i).length > 0);
}

export function buildAnswers(questions: AskQuestion[], selections: Selections, texts?: TypedAnswers): Record<string, string> {
    const answers: Record<string, string> = {};
    questions.forEach((q, i) => {
        const text = typed(texts, i);
        const labels = Array.from(selections.get(i) ?? [])
            .map((idx) => q.options[idx]?.label)
            .filter((label): label is string => !!label);
        const parts = q.multiSelect ? [...labels, ...(text ? [text] : [])] : text ? [text] : labels;
        if (parts.length > 0) answers[q.question] = parts.join(', ');
    });
    return answers;
}
