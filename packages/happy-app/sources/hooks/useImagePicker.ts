import { useState, useCallback, useRef, useEffect } from 'react';
import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';
import * as DocumentPicker from 'expo-document-picker';
import { ActionSheetIOS, Image as RNImage, Platform, type View } from 'react-native';
import { Modal } from '@/modal';
import { haptic } from '@/orbit';
import { storage } from '@/sync/storage';
import { isRigMetadataV1 } from '@/sync/rig';
import { attachSheetStore } from '@/stage/attach/attachSheetStore';
import { remainingSlots, tileAvailability, type TileId } from '@/stage/attach/attachRules';
import { generateThumbhash } from '@/utils/thumbhash';
import { t } from '@/text';
import type { AttachmentPreview, RejectedAttachment } from '@/sync/attachmentTypes';
import {
    MAX_ATTACHMENTS_PER_MESSAGE,
    admitAttachments,
    type AttachmentRejectionReason,
} from '@/sync/attachmentLimits';

const IOS_ATTACHMENT_JPEG_QUALITY = 0.92;

export type { AttachmentPreview };

function attachmentId(prefix: string): string {
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

export type AttachSource = 'camera' | 'library' | 'cancel';

type UseImagePickerResult = {
    selectedImages: AttachmentPreview[];
    rejected: RejectedAttachment[];
    pickImages: () => Promise<void>;
    captureImage: () => Promise<void>;
    pickFiles: () => Promise<void>;
    attachImages: (anchor?: React.RefObject<View | null>) => void;
    removeImage: (id: string) => void;
    clearImages: () => void;
    addImages: (previews: Omit<AttachmentPreview, 'id'>[]) => void;
    rejectAttachments: (items: { name: string; reason: AttachmentRejectionReason }[]) => void;
    dismissRejected: (id: string) => void;
};

export function presentAttachSourceSheet(): Promise<AttachSource> {
    return new Promise<AttachSource>((resolve) => {
        const takePhoto = t('imageUpload.takePhoto');
        const chooseFromLibrary = t('imageUpload.chooseFromLibrary');
        const cancel = t('common.cancel');

        if (Platform.OS === 'ios') {
            ActionSheetIOS.showActionSheetWithOptions(
                {
                    options: [takePhoto, chooseFromLibrary, cancel],
                    cancelButtonIndex: 2,
                },
                (index) => {
                    if (index === 0) resolve('camera');
                    else if (index === 1) resolve('library');
                    else resolve('cancel');
                },
            );
            return;
        }

        Modal.alert(t('imageUpload.attachTitle'), undefined, [
            { text: takePhoto, onPress: () => resolve('camera') },
            { text: chooseFromLibrary, onPress: () => resolve('library') },
            { text: cancel, style: 'cancel', onPress: () => resolve('cancel') },
        ]);
    });
}

function withJpegExtension(fileName: string | null | undefined): string {
    const fallback = `image_${Date.now()}.jpg`;
    const name = fileName?.trim() || fallback;
    const extensionIndex = name.lastIndexOf('.');
    const stem = extensionIndex > 0 ? name.slice(0, extensionIndex) : name;
    return `${stem}.jpg`;
}

export async function normalizePickedAssetForUpload(asset: ImagePicker.ImagePickerAsset): Promise<{
    uri: string;
    width: number;
    height: number;
    mimeType: string;
    name: string;
}> {
    if (Platform.OS !== 'ios') {
        return {
            uri: asset.uri,
            width: asset.width,
            height: asset.height,
            mimeType: asset.mimeType ?? 'image/jpeg',
            name: asset.fileName ?? `image_${Date.now()}.jpg`,
        };
    }

    const converted = await manipulateAsync(asset.uri, [], {
        compress: IOS_ATTACHMENT_JPEG_QUALITY,
        format: SaveFormat.JPEG,
    });

    return {
        uri: converted.uri,
        width: converted.width || asset.width,
        height: converted.height || asset.height,
        mimeType: 'image/jpeg',
        name: withJpegExtension(asset.fileName),
    };
}

function measureImage(uri: string): Promise<{ width: number; height: number } | null> {
    return new Promise((resolve) => {
        RNImage.getSize(uri, (width, height) => resolve({ width, height }), () => resolve(null));
    });
}

const REJECTION_VISIBLE_MS = 6000;

const stagedAttachmentsByScope = new Map<string, AttachmentPreview[]>();

export function useImagePicker(scopeKey?: string): UseImagePickerResult {
    const [selectedImages, setSelectedImagesState] = useState<AttachmentPreview[]>(
        () => (scopeKey ? stagedAttachmentsByScope.get(scopeKey) ?? [] : []),
    );
    const [rejected, setRejected] = useState<RejectedAttachment[]>([]);
    const scopeKeyRef = useRef(scopeKey);
    scopeKeyRef.current = scopeKey;
    const hydratedScopeRef = useRef(scopeKey);
    useEffect(() => {
        if (hydratedScopeRef.current === scopeKey) return;
        hydratedScopeRef.current = scopeKey;
        setSelectedImagesState(scopeKey ? stagedAttachmentsByScope.get(scopeKey) ?? [] : []);
    }, [scopeKey]);
    const setSelectedImages = useCallback((update: React.SetStateAction<AttachmentPreview[]>) => {
        setSelectedImagesState((prev) => {
            const next = typeof update === 'function' ? update(prev) : update;
            const scope = scopeKeyRef.current;
            if (scope) {
                if (next.length > 0) stagedAttachmentsByScope.set(scope, next);
                else stagedAttachmentsByScope.delete(scope);
            }
            return next;
        });
    }, []);
    // Ref tracks current count to avoid stale closures on rapid taps.
    const selectedCountRef = useRef(0);
    useEffect(() => {
        selectedCountRef.current = selectedImages.length;
    }, [selectedImages]);

    const rejectionTimers = useRef<ReturnType<typeof setTimeout>[]>([]);
    useEffect(() => () => {
        rejectionTimers.current.forEach(clearTimeout);
        rejectionTimers.current = [];
    }, []);

    const dismissRejected = useCallback((id: string) => {
        setRejected(prev => prev.filter(r => r.id !== id));
    }, []);

    const pushRejections = useCallback((items: { name: string; reason: AttachmentRejectionReason }[]) => {
        if (items.length === 0) return;
        haptic('refuse');
        const entries: RejectedAttachment[] = items.map(item => ({
            id: attachmentId('rejected'),
            name: item.name,
            reason: item.reason,
        }));
        setRejected(prev => [...prev, ...entries]);
        const timer = setTimeout(() => {
            const ids = new Set(entries.map(e => e.id));
            setRejected(prev => prev.filter(r => !ids.has(r.id)));
        }, REJECTION_VISIBLE_MS);
        rejectionTimers.current.push(timer);
    }, []);

    const rejectAttachments = useCallback((items: { name: string; reason: AttachmentRejectionReason }[]) => {
        pushRejections(items);
    }, [pushRejections]);

    const requestPermission = useCallback(async (): Promise<boolean> => {
        if (Platform.OS === 'web') return true;

        const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (status !== 'granted') {
            Modal.alert(
                t('imageUpload.permissionTitle'),
                t('imageUpload.permissionMessage'),
                [{ text: t('common.ok') }],
            );
            return false;
        }
        return true;
    }, []);

    const requestCameraPermission = useCallback(async (): Promise<boolean> => {
        const { status } = await ImagePicker.requestCameraPermissionsAsync();
        if (status !== 'granted') {
            Modal.alert(
                t('imageUpload.cameraPermissionTitle'),
                t('imageUpload.cameraPermissionMessage'),
                [{ text: t('common.ok') }],
            );
            return false;
        }
        return true;
    }, []);

    const claimRemainingSlots = useCallback((): number | null => {
        const remaining = MAX_ATTACHMENTS_PER_MESSAGE - selectedCountRef.current;
        if (remaining <= 0) {
            Modal.alert(
                t('imageUpload.limitTitle'),
                t('imageUpload.limitMessage', { max: MAX_ATTACHMENTS_PER_MESSAGE }),
                [{ text: t('common.ok') }],
            );
            return null;
        }
        return remaining;
    }, []);

    const ingestAssets = useCallback(async (
        assets: ImagePicker.ImagePickerAsset[],
    ) => {
        const { accepted, rejected: refused } = admitAttachments(
            assets.map((asset) => ({ asset, name: asset.fileName ?? 'image', size: asset.fileSize ?? 0 })),
            selectedCountRef.current,
        );
        pushRejections(refused);

        const previews: AttachmentPreview[] = [];
        for (const { asset, size } of accepted) {
            const normalized = await normalizePickedAssetForUpload(asset);

            // Skip thumbhash if dimensions are unavailable (prevents divide-by-zero).
            const thumbhash = (normalized.width > 0 && normalized.height > 0)
                ? await generateThumbhash(normalized.uri, normalized.width, normalized.height)
                : undefined;

            previews.push({
                id: attachmentId('pick'),
                kind: 'image',
                uri: normalized.uri,
                width: normalized.width,
                height: normalized.height,
                mimeType: normalized.mimeType,
                size,
                name: normalized.name,
                thumbhash,
            });
        }

        if (previews.length > 0) {
            haptic('confirm');
            setSelectedImages(prev => [...prev, ...previews].slice(0, MAX_ATTACHMENTS_PER_MESSAGE));
        }
    }, [pushRejections]);

    const pickImages = useCallback(async () => {
        const hasPermission = await requestPermission();
        if (!hasPermission) return;

        const remaining = claimRemainingSlots();
        if (remaining === null) return;

        const result = await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'], // expo-image-picker ~55: MediaTypeOptions deprecated
            allowsMultipleSelection: true,
            selectionLimit: remaining,
            quality: 1, // request full-resolution source; iOS upload is normalized below
            exif: false,
        });

        if (result.canceled || !result.assets.length) return;

        await ingestAssets(result.assets);
    }, [requestPermission, claimRemainingSlots, ingestAssets]);

    const captureImage = useCallback(async () => {
        if (Platform.OS === 'web') return;

        const hasPermission = await requestCameraPermission();
        if (!hasPermission) return;

        const remaining = claimRemainingSlots();
        if (remaining === null) return;

        const result = await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            cameraType: ImagePicker.CameraType.back,
            quality: 1,
            exif: false,
        });

        if (result.canceled || !result.assets.length) return;

        await ingestAssets(result.assets);
    }, [requestCameraPermission, claimRemainingSlots, ingestAssets]);

    const pickFiles = useCallback(async () => {
        const remaining = claimRemainingSlots();
        if (remaining === null) return;

        const result = await DocumentPicker.getDocumentAsync({
            type: '*/*',
            multiple: true,
            copyToCacheDirectory: true,
        });
        if (result.canceled || !result.assets.length) return;

        const { accepted, rejected: refused } = admitAttachments(
            result.assets.map((asset) => ({ asset, name: asset.name, size: asset.size ?? 0 })),
            selectedCountRef.current,
        );
        pushRejections(refused);

        const previews: AttachmentPreview[] = [];
        for (const { asset, size } of accepted) {
            const mimeType = asset.mimeType ?? 'application/octet-stream';
            let width = 0;
            let height = 0;
            let thumbhash: string | undefined;
            let kind: AttachmentPreview['kind'] = 'file';
            if (mimeType.startsWith('image/')) {
                const dims = await measureImage(asset.uri);
                if (dims) {
                    kind = 'image';
                    width = dims.width;
                    height = dims.height;
                    thumbhash = await generateThumbhash(asset.uri, width, height);
                }
            }
            previews.push({
                id: attachmentId('file'),
                kind,
                uri: asset.uri,
                width,
                height,
                mimeType,
                size,
                name: asset.name,
                thumbhash,
            });
        }
        if (previews.length > 0) {
            haptic('confirm');
            setSelectedImages(prev => [...prev, ...previews].slice(0, MAX_ATTACHMENTS_PER_MESSAGE));
        }
    }, [claimRemainingSlots, pushRejections, setSelectedImages]);

    const attachImages = useCallback((anchor?: React.RefObject<View | null>) => {
        const scope = scopeKeyRef.current;
        const metadata = scope ? storage.getState().sessions[scope]?.metadata : null;
        const mediaTypes = isRigMetadataV1(metadata) ? metadata?.capabilities?.attachments.mediaTypes ?? [] : null;
        const attached = selectedCountRef.current;

        attachSheetStore.open({
            anchor: anchor ?? null,
            availability: tileAvailability({ attached, mediaTypes }),
            remaining: remainingSlots(attached),
            onChoose: (tile: TileId) => {
                if (tile === 'photos') void pickImages();
                else if (tile === 'camera') void captureImage();
                else void pickFiles();
            },
        });
    }, [pickImages, captureImage, pickFiles]);

    const removeImage = useCallback((id: string) => {
        setSelectedImages(prev => prev.filter(img => img.id !== id));
    }, []);

    const clearImages = useCallback(() => {
        setSelectedImages([]);
        setRejected([]);
    }, []);

    const addImages = useCallback((previews: Omit<AttachmentPreview, 'id'>[]) => {
        if (previews.length === 0) return;

        const { accepted, rejected: refused } = admitAttachments(previews, selectedCountRef.current);
        pushRejections(refused);
        if (accepted.length === 0) return;

        selectedCountRef.current += accepted.length;
        const admitted = accepted.map(p => ({ ...p, id: attachmentId('drop') }));
        setSelectedImages(prev => [...prev, ...admitted].slice(0, MAX_ATTACHMENTS_PER_MESSAGE));
    }, [pushRejections]);

    return {
        selectedImages,
        rejected,
        pickImages,
        captureImage,
        pickFiles,
        attachImages,
        removeImage,
        clearImages,
        addImages,
        rejectAttachments,
        dismissRejected,
    };
}
