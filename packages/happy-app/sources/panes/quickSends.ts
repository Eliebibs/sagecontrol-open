export type QuickSend = {
    key: string;
    label: string;
    text: string;
};

export const QUICK_SENDS: readonly QuickSend[] = [
    {
        key: 'tldr',
        label: 'TLDR',
        text: 'TLDR',
    },
];
