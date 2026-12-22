export type AttachmentKind = 'image' | 'file';

export type AttachmentPreview = {
    /** Stable unique identifier for use as React key and for removal. */
    id: string;
    kind: AttachmentKind;
    uri: string;
    width: number;
    height: number;
    mimeType: string;
    /** May be 0 if the system did not provide the file size. */
    size: number;
    name: string;
    thumbhash?: string;
};

export type RejectedAttachment = {
    id: string;
    name: string;
    reason: 'too-large' | 'limit-reached' | 'unreadable';
};

/** Result of a successful attachment upload — ready to build a file event. */
export type UploadedAttachment = {
    ref: string;
    name: string;
    size: number;
    mimeType: string;
    width: number;
    height: number;
    thumbhash?: string;
};
