import { MAX_ATTACHMENTS_PER_MESSAGE } from '@/sync/attachmentLimits';

export type TileId = 'photos' | 'camera' | 'files';

export type TileAvailability =
    | { enabled: true }
    | { enabled: false; reason: 'limit-reached' | 'images-only' };

export function policyAcceptsFiles(mediaTypes: string[] | null | undefined): boolean {
    if (!mediaTypes) return true;
    return mediaTypes.some((type) => type === '*/*' || type === '*' || !type.startsWith('image/'));
}

export function tileAvailability(opts: {
    attached: number;
    mediaTypes: string[] | null | undefined;
    max?: number;
}): Record<TileId, TileAvailability> {
    const max = opts.max ?? MAX_ATTACHMENTS_PER_MESSAGE;
    if (opts.attached >= max) {
        const full: TileAvailability = { enabled: false, reason: 'limit-reached' };
        return { photos: full, camera: full, files: full };
    }
    return {
        photos: { enabled: true },
        camera: { enabled: true },
        files: policyAcceptsFiles(opts.mediaTypes)
            ? { enabled: true }
            : { enabled: false, reason: 'images-only' },
    };
}

export function remainingSlots(attached: number, max: number = MAX_ATTACHMENTS_PER_MESSAGE): number {
    return Math.max(0, max - attached);
}
