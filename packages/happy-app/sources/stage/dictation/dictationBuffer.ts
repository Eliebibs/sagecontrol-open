export interface DictationBuffer {
    base: string;
    order: readonly string[];
    interim: Readonly<Record<string, string>>;
    done: Readonly<Record<string, string>>;
    written: string;
}

export function createDictationBuffer(base: string): DictationBuffer {
    return { base, order: [], interim: {}, done: {}, written: base };
}

function withSegment(buf: DictationBuffer, id: string): readonly string[] {
    return buf.order.includes(id) ? buf.order : [...buf.order, id];
}

export function applyDelta(buf: DictationBuffer, id: string, delta: string): DictationBuffer {
    if (!delta || id in buf.done) return buf;
    return { ...buf, order: withSegment(buf, id), interim: { ...buf.interim, [id]: (buf.interim[id] ?? '') + delta } };
}

export function applyCompleted(buf: DictationBuffer, id: string, transcript: string): DictationBuffer {
    const { [id]: _drop, ...interim } = buf.interim;
    const final = transcript.trim();
    return { ...buf, order: withSegment(buf, id), interim, done: { ...buf.done, [id]: final } };
}

export function rebase(buf: DictationBuffer, fieldText: string): DictationBuffer {
    if (fieldText === buf.written) return buf;
    return { base: fieldText, order: [], interim: {}, done: {}, written: fieldText };
}

function joinWords(left: string, right: string): string {
    const r = right.trim();
    if (!r) return left;
    if (!left || /\s$/.test(left)) return left + r;
    return `${left} ${r}`;
}

export function renderDictation(buf: DictationBuffer): string {
    let out = buf.base;
    for (const id of buf.order) {
        const text = id in buf.done ? buf.done[id] : (buf.interim[id] ?? '');
        out = joinWords(out, text);
    }
    return out;
}

export function markWritten(buf: DictationBuffer, text: string): DictationBuffer {
    return { ...buf, written: text };
}
