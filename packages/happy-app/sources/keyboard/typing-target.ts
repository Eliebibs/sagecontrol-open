export function isTypingTarget(target: EventTarget | null): boolean {
    const element = target as HTMLElement | null;
    if (!element || typeof element !== 'object') return false;
    if (element.isContentEditable || element.closest?.('[data-remote-browser]')) return true;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(element.tagName)) return true;
    return ['textbox', 'combobox', 'searchbox'].includes(element.getAttribute?.('role') ?? '');
}
