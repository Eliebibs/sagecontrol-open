export type TextPiece = { text: string; copy: boolean };

const TOKEN = /[A-Za-z0-9][A-Za-z0-9_.:-]*[A-Za-z0-9]/g;

function looksLikeId(token: string): boolean {
    if (/^\d{6,}$/.test(token)) return true;
    if (token.length < 8 || !/\d/.test(token) || !/[A-Za-z]/.test(token)) return false;
    return !/^\d{4}-\d{2}-\d{2}/.test(token) && !/^v?\d+(\.\d+)+[a-z]?$/i.test(token) && !/^\d+(:\d+)+(am|pm)?$/i.test(token);
}

export function splitCopyTokens(text: string): TextPiece[] {
    const pieces: TextPiece[] = [];
    let last = 0;
    for (const match of text.matchAll(TOKEN)) {
        if (!looksLikeId(match[0])) continue;
        const start = match.index ?? 0;
        if (start > last) pieces.push({ text: text.slice(last, start), copy: false });
        pieces.push({ text: match[0], copy: true });
        last = start + match[0].length;
    }
    if (last < text.length) pieces.push({ text: text.slice(last), copy: false });
    return pieces;
}
