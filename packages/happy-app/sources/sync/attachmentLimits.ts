export const MAX_ATTACHMENTS_PER_MESSAGE = 20;

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

export const MAX_ATTACHMENT_MB = MAX_ATTACHMENT_BYTES / 1024 / 1024;

export type AttachmentRejectionReason = 'too-large' | 'limit-reached' | 'unreadable';

export type AdmissionCandidate = {
    name: string;
    size: number;
};

export type AdmissionResult<T extends AdmissionCandidate> = {
    accepted: T[];
    rejected: { name: string; reason: AttachmentRejectionReason }[];
};

export function admitAttachments<T extends AdmissionCandidate>(
    candidates: T[],
    alreadyAttached: number,
): AdmissionResult<T> {
    const accepted: T[] = [];
    const rejected: { name: string; reason: AttachmentRejectionReason }[] = [];
    let remaining = Math.max(0, MAX_ATTACHMENTS_PER_MESSAGE - alreadyAttached);

    for (const candidate of candidates) {
        if (candidate.size > MAX_ATTACHMENT_BYTES) {
            rejected.push({ name: candidate.name, reason: 'too-large' });
            continue;
        }
        if (remaining <= 0) {
            rejected.push({ name: candidate.name, reason: 'limit-reached' });
            continue;
        }
        accepted.push(candidate);
        remaining -= 1;
    }

    return { accepted, rejected };
}
