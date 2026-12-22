const ABSOLUTE_PATH_RE = /^(?:~\/|\/)[^\s]+$/;

export function isAbsoluteFilePath(text: string): boolean {
    const trimmed = text.trim();
    if (trimmed.length < 2) return false;
    if (!ABSOLUTE_PATH_RE.test(trimmed)) return false;
    if (trimmed.startsWith('//')) return false;
    if (trimmed.includes('://')) return false;
    return true;
}
