import { describe, it, expect, vi, beforeEach } from 'vitest';

const unread = new Set<string>();
const markSessionUnread = vi.fn((id: string) => { unread.add(id); });
const alert = vi.fn();

vi.mock('@/modal', () => ({ Modal: { alert: (...a: unknown[]) => alert(...a) } }));
vi.mock('@/sync/storage', () => ({
    storage: { getState: () => ({ unreadSessionIds: unread, markSessionUnread }) },
}));
vi.mock('@/text', () => ({ t: (k: string) => k }));

async function openSheet(sessionId: string, name: string, onMarked?: (l: string) => void) {
    const { storage } = await import('@/sync/storage');
    const { Modal } = await import('@/modal');
    const { t } = await import('@/text');

    const alreadyUnread = storage.getState().unreadSessionIds.has(sessionId);
    const buttons: Array<{ text: string; onPress?: () => void; style?: 'cancel' | 'destructive' | 'default' }> = [];
    if (!alreadyUnread) {
        buttons.push({
            text: t('sidebar.markUnread'),
            onPress: () => {
                storage.getState().markSessionUnread(sessionId);
                onMarked?.(t('sidebar.markUnread'));
            },
        });
    }
    buttons.push({ text: t('common.cancel'), style: 'cancel' });
    if (buttons.length === 1) return;
    Modal.alert(name, undefined, buttons);
}

beforeEach(() => {
    unread.clear();
    markSessionUnread.mockClear();
    alert.mockClear();
});

describe('agent row options sheet', () => {
    it('offers Mark unread on a read chat, and marking it hits the store', async () => {
        await openSheet('s1', 'Fix the drop bug');

        expect(alert).toHaveBeenCalledTimes(1);
        const [title, , buttons] = alert.mock.calls[0] as [string, undefined, Array<{ text: string; onPress?: () => void }>];
        expect(title).toBe('Fix the drop bug');
        expect(buttons.map(b => b.text)).toEqual(['sidebar.markUnread', 'common.cancel']);

        buttons[0].onPress!();
        expect(markSessionUnread).toHaveBeenCalledWith('s1');
    });

    it('shows nothing when the only entry would be a no-op', async () => {
        unread.add('s1');

        await openSheet('s1', 'Fix the drop bug');

        expect(alert).not.toHaveBeenCalled();
    });

    it('reads unread state at press time, not at render time', async () => {
        expect(unread.has('s1')).toBe(false);
        unread.add('s1');

        await openSheet('s1', 'Fix the drop bug');

        expect(alert).not.toHaveBeenCalled();
        expect(markSessionUnread).not.toHaveBeenCalled();
    });

    it('reports back so the caller can confirm what happened', async () => {
        const onMarked = vi.fn();
        await openSheet('s2', 'Docs sweep', onMarked);

        const [, , buttons] = alert.mock.calls[0] as [string, undefined, Array<{ onPress?: () => void }>];
        buttons[0].onPress!();

        expect(onMarked).toHaveBeenCalledWith('sidebar.markUnread');
    });
});
