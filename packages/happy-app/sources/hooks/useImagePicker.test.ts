import { beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;

const mocks = vi.hoisted(() => ({
    platform: { OS: 'ios' },
    requestMediaLibraryPermissionsAsync: vi.fn(),
    requestCameraPermissionsAsync: vi.fn(),
    launchImageLibraryAsync: vi.fn(),
    launchCameraAsync: vi.fn(),
    manipulateAsync: vi.fn(),
    generateThumbhash: vi.fn(),
    showActionSheetWithOptions: vi.fn(),
    alert: vi.fn(),
    getDocumentAsync: vi.fn(),
    haptic: vi.fn(),
}));

vi.mock('react-native', () => ({
    Platform: mocks.platform,
    Image: { getSize: (_u: string, ok: (w: number, h: number) => void) => ok(40, 30) },
    ActionSheetIOS: { showActionSheetWithOptions: mocks.showActionSheetWithOptions },
}));

vi.mock('expo-image-picker', () => ({
    CameraType: { back: 'back', front: 'front' },
    requestMediaLibraryPermissionsAsync: mocks.requestMediaLibraryPermissionsAsync,
    requestCameraPermissionsAsync: mocks.requestCameraPermissionsAsync,
    launchImageLibraryAsync: mocks.launchImageLibraryAsync,
    launchCameraAsync: mocks.launchCameraAsync,
}));

vi.mock('expo-image-manipulator', () => ({
    SaveFormat: { JPEG: 'jpeg' },
    manipulateAsync: mocks.manipulateAsync,
}));

vi.mock('expo-document-picker', () => ({ getDocumentAsync: mocks.getDocumentAsync }));
vi.mock('@/orbit', () => ({ haptic: mocks.haptic }));
vi.mock('@/sync/storage', () => ({ storage: { getState: () => ({ sessions: {} }) } }));

vi.mock('@/modal', () => ({
    Modal: { alert: mocks.alert },
}));

vi.mock('@/text', () => ({
    t: (key: string) => key,
}));

vi.mock('@/utils/thumbhash', () => ({
    generateThumbhash: mocks.generateThumbhash,
}));

import { attachSheetStore } from '@/stage/attach/attachSheetStore';
import { createElement } from 'react';
// @ts-ignore
import TestRenderer, { act } from 'react-test-renderer';
import {
    normalizePickedAssetForUpload,
    presentAttachSourceSheet,
    useImagePicker,
    type AttachSource,
} from './useImagePicker';

function renderImagePicker() {
    const ref: { current: ReturnType<typeof useImagePicker> | null } = { current: null };
    function Probe() {
        ref.current = useImagePicker();
        return null;
    }
    act(() => {
        TestRenderer.create(createElement(Probe));
    });
    return ref as { current: ReturnType<typeof useImagePicker> };
}

const CAPTURED_ASSET = {
    uri: 'file:///tmp/capture.jpg',
    width: 3024,
    height: 4032,
    fileName: 'capture.jpg',
    fileSize: 1_200_000,
    mimeType: 'image/jpeg',
};

describe('normalizePickedAssetForUpload', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.platform.OS = 'ios';
    });

    it('normalizes iOS image picker assets to JPEG before upload', async () => {
        mocks.manipulateAsync.mockResolvedValue({
            uri: 'file:///tmp/ImageManipulator/IMG_9824.jpg',
            width: 4032,
            height: 3024,
        });

        const normalized = await normalizePickedAssetForUpload({
            uri: 'file:///tmp/IMG_9824.HEIC',
            width: 4032,
            height: 3024,
            fileName: 'IMG_9824.HEIC',
            fileSize: 2_701_533,
        });

        expect(mocks.manipulateAsync).toHaveBeenCalledWith(
            'file:///tmp/IMG_9824.HEIC',
            [],
            { compress: expect.any(Number), format: 'jpeg' },
        );
        expect(normalized).toEqual({
            uri: 'file:///tmp/ImageManipulator/IMG_9824.jpg',
            mimeType: 'image/jpeg',
            name: 'IMG_9824.jpg',
            width: 4032,
            height: 3024,
        });
    });
});

describe('presentAttachSourceSheet', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.platform.OS = 'ios';
    });

    it('offers camera, library and cancel in a native iOS action sheet', async () => {
        mocks.showActionSheetWithOptions.mockImplementation((_opts: any, cb: any) => cb(0));

        const source = await presentAttachSourceSheet();

        expect(source).toBe('camera');
        expect(mocks.showActionSheetWithOptions).toHaveBeenCalledWith(
            {
                options: ['imageUpload.takePhoto', 'imageUpload.chooseFromLibrary', 'common.cancel'],
                cancelButtonIndex: 2,
            },
            expect.any(Function),
        );
    });

    it.each<[number, AttachSource]>([[0, 'camera'], [1, 'library'], [2, 'cancel']])(
        'maps iOS sheet index %i to %s',
        async (index, expected) => {
            mocks.showActionSheetWithOptions.mockImplementation((_o: any, cb: any) => cb(index));
            await expect(presentAttachSourceSheet()).resolves.toBe(expected);
        },
    );

    it('falls back to the app Modal on Android, with the same three choices', async () => {
        mocks.platform.OS = 'android';
        mocks.alert.mockImplementationOnce((_t: string, _m: any, buttons: any[]) => {
            buttons[1].onPress();
        });

        await expect(presentAttachSourceSheet()).resolves.toBe('library');
        expect(mocks.showActionSheetWithOptions).not.toHaveBeenCalled();
        const [, , buttons] = mocks.alert.mock.calls[0];
        expect(buttons.map((b: any) => b.text)).toEqual([
            'imageUpload.takePhoto', 'imageUpload.chooseFromLibrary', 'common.cancel',
        ]);
        expect(buttons[2].style).toBe('cancel');
    });
});

describe('useImagePicker camera capture', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.platform.OS = 'ios';
        mocks.generateThumbhash.mockResolvedValue('thumb');
        mocks.manipulateAsync.mockResolvedValue({
            uri: 'file:///tmp/ImageManipulator/capture.jpg',
            width: 3024,
            height: 4032,
        });
    });

    it('captures a photo and runs it through the same pipeline as a picked one', async () => {
        mocks.requestCameraPermissionsAsync.mockResolvedValue({ status: 'granted' });
        mocks.launchCameraAsync.mockResolvedValue({ canceled: false, assets: [CAPTURED_ASSET] });

        const hook = renderImagePicker();
        await act(async () => { await hook.current.captureImage(); });

        expect(mocks.launchCameraAsync).toHaveBeenCalledWith({
            mediaTypes: ['images'],
            cameraType: 'back',
            quality: 1,
            exif: false,
        });
        expect(mocks.manipulateAsync).toHaveBeenCalledWith(
            'file:///tmp/capture.jpg', [], { compress: 0.92, format: 'jpeg' },
        );
        expect(hook.current.selectedImages).toHaveLength(1);
        expect(hook.current.selectedImages[0]).toMatchObject({
            uri: 'file:///tmp/ImageManipulator/capture.jpg',
            mimeType: 'image/jpeg',
            name: 'capture.jpg',
            size: 1_200_000,
            thumbhash: 'thumb',
        });
    });

    it('explains a CAMERA denial with camera copy, not photo-library copy', async () => {
        mocks.requestCameraPermissionsAsync.mockResolvedValue({ status: 'denied' });

        const hook = renderImagePicker();
        await act(async () => { await hook.current.captureImage(); });

        expect(mocks.alert).toHaveBeenCalledWith(
            'imageUpload.cameraPermissionTitle',
            'imageUpload.cameraPermissionMessage',
            [{ text: 'common.ok' }],
        );
        expect(mocks.launchCameraAsync).not.toHaveBeenCalled();
        expect(mocks.requestMediaLibraryPermissionsAsync).not.toHaveBeenCalled();
        expect(hook.current.selectedImages).toHaveLength(0);
    });

    it('rejects an oversized capture without adding it, and says why in the strip', async () => {
        mocks.requestCameraPermissionsAsync.mockResolvedValue({ status: 'granted' });
        mocks.launchCameraAsync.mockResolvedValue({
            canceled: false,
            assets: [{ ...CAPTURED_ASSET, fileSize: 11 * 1024 * 1024 }],
        });

        const hook = renderImagePicker();
        await act(async () => { await hook.current.captureImage(); });

        expect(hook.current.selectedImages).toHaveLength(0);
        expect(hook.current.rejected).toEqual([
            expect.objectContaining({ name: CAPTURED_ASSET.fileName, reason: 'too-large' }),
        ]);
        expect(mocks.alert).not.toHaveBeenCalled();
    });

    it('adds nothing when the camera is cancelled', async () => {
        mocks.requestCameraPermissionsAsync.mockResolvedValue({ status: 'granted' });
        mocks.launchCameraAsync.mockResolvedValue({ canceled: true, assets: [] });

        const hook = renderImagePicker();
        await act(async () => { await hook.current.captureImage(); });

        expect(hook.current.selectedImages).toHaveLength(0);
        expect(mocks.alert).not.toHaveBeenCalled();
    });
});

describe('useImagePicker attach dispatch', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mocks.platform.OS = 'ios';
        mocks.generateThumbhash.mockResolvedValue('thumb');
        mocks.manipulateAsync.mockResolvedValue({
            uri: 'file:///tmp/ImageManipulator/capture.jpg', width: 10, height: 10,
        });
    });

    it('opens the attach sheet with every tile enabled and the right slot count', () => {
        const hook = renderImagePicker();
        act(() => { hook.current.attachImages(); });

        const req = attachSheetStore.get()!;
        expect(req.remaining).toBe(20);
        expect(req.availability.photos.enabled).toBe(true);
        expect(req.availability.camera.enabled).toBe(true);
        expect(req.availability.files.enabled).toBe(true);
        expect(mocks.showActionSheetWithOptions).not.toHaveBeenCalled();
    });

    it('routes the Camera tile to the camera and the Photos tile to the library', async () => {
        mocks.requestCameraPermissionsAsync.mockResolvedValue({ status: 'granted' });
        mocks.launchCameraAsync.mockResolvedValue({ canceled: true, assets: [] });
        mocks.requestMediaLibraryPermissionsAsync.mockResolvedValue({ status: 'granted' });
        mocks.launchImageLibraryAsync.mockResolvedValue({ canceled: true, assets: [] });

        const hook = renderImagePicker();
        act(() => { hook.current.attachImages(); });
        await act(async () => { attachSheetStore.get()!.onChoose('camera'); });
        expect(mocks.launchCameraAsync).toHaveBeenCalledWith(expect.objectContaining({ cameraType: 'back' }));

        await act(async () => { attachSheetStore.get()!.onChoose('photos'); });
        expect(mocks.launchImageLibraryAsync).toHaveBeenCalledWith({
            mediaTypes: ['images'],
            allowsMultipleSelection: true,
            selectionLimit: 20,
            quality: 1,
            exif: false,
        });
    });

    it('stages a picked document as a file chip and fires the confirm haptic', async () => {
        mocks.getDocumentAsync.mockResolvedValue({
            canceled: false,
            assets: [{ uri: 'file:///a.pdf', name: 'a.pdf', size: 2048, mimeType: 'application/pdf' }],
        });
        const hook = renderImagePicker();
        await act(async () => { await hook.current.pickFiles(); });

        expect(hook.current.selectedImages).toHaveLength(1);
        expect(hook.current.selectedImages[0]).toMatchObject({ kind: 'file', name: 'a.pdf', mimeType: 'application/pdf' });
        expect(mocks.haptic).toHaveBeenCalledWith('confirm');
    });

    it('refuses an oversized document by name with the refuse haptic', async () => {
        mocks.getDocumentAsync.mockResolvedValue({
            canceled: false,
            assets: [{ uri: 'file:///big.zip', name: 'big.zip', size: 50 * 1024 * 1024, mimeType: 'application/zip' }],
        });
        const hook = renderImagePicker();
        await act(async () => { await hook.current.pickFiles(); });

        expect(hook.current.selectedImages).toHaveLength(0);
        expect(hook.current.rejected[0]).toMatchObject({ name: 'big.zip', reason: 'too-large' });
        expect(mocks.haptic).toHaveBeenCalledWith('refuse');
    });

    it('disables every tile once the message is full', () => {
        const hook = renderImagePicker();
        act(() => {
            hook.current.addImages(
                Array.from({ length: 20 }, () => ({
                    uri: 'u', width: 1, height: 1, kind: 'image',
                    mimeType: 'image/jpeg', size: 1, name: 'n',
                })) as any,
            );
        });
        act(() => { hook.current.attachImages(); });

        const req = attachSheetStore.get()!;
        expect(req.remaining).toBe(0);
        expect(req.availability.photos).toEqual({ enabled: false, reason: 'limit-reached' });
        expect(mocks.alert).not.toHaveBeenCalled();
    });
});

describe('scoped attachment persistence', () => {
    function renderScoped(scopeKey: string) {
        const ref: { current: ReturnType<typeof useImagePicker> | null } = { current: null };
        function Probe() {
            ref.current = useImagePicker(scopeKey);
            return null;
        }
        let renderer: TestRenderer.ReactTestRenderer;
        act(() => {
            renderer = TestRenderer.create(createElement(Probe));
        });
        return { ref: ref as { current: ReturnType<typeof useImagePicker> }, unmount: () => act(() => renderer.unmount()) };
    }

    it('rehydrates staged images across a remount of the same scope', () => {
        const first = renderScoped('session-remount');
        act(() => {
            first.ref.current.addImages([
                { uri: 'file:///tmp/a.jpg', width: 10, height: 10, mimeType: 'image/jpeg', name: 'a.jpg', size: 1000, kind: 'image' as const },
            ]);
        });
        expect(first.ref.current.selectedImages).toHaveLength(1);
        first.unmount();

        const second = renderScoped('session-remount');
        expect(second.ref.current.selectedImages).toHaveLength(1);
        expect(second.ref.current.selectedImages[0].name).toBe('a.jpg');
        second.unmount();
    });

    it('keeps scopes independent and clears the stage on clearImages', () => {
        const a = renderScoped('session-a');
        act(() => {
            a.ref.current.addImages([
                { uri: 'file:///tmp/a.jpg', width: 10, height: 10, mimeType: 'image/jpeg', name: 'a.jpg', size: 1000, kind: 'image' as const },
            ]);
        });
        const b = renderScoped('session-b');
        expect(b.ref.current.selectedImages).toHaveLength(0);
        act(() => { a.ref.current.clearImages(); });
        a.unmount();
        const aAgain = renderScoped('session-a');
        expect(aAgain.ref.current.selectedImages).toHaveLength(0);
        aAgain.unmount();
        b.unmount();
    });
});

describe('scope retargeting on a live instance', () => {
    it('swaps staged sets when scopeKey changes and leaks nothing', () => {
        const ref: { current: ReturnType<typeof useImagePicker> | null } = { current: null };
        let setScope: (s: string) => void = () => { };
        function Probe() {
            const [scope, set] = (require('react') as typeof import('react')).useState('retarget-a');
            setScope = set;
            ref.current = useImagePicker(scope);
            return null;
        }
        let renderer: TestRenderer.ReactTestRenderer;
        act(() => { renderer = TestRenderer.create(createElement(Probe)); });

        act(() => {
            ref.current!.addImages([
                { uri: 'file:///tmp/a.jpg', width: 10, height: 10, mimeType: 'image/jpeg', name: 'a.jpg', size: 1000, kind: 'image' as const },
            ]);
        });
        expect(ref.current!.selectedImages).toHaveLength(1);

        act(() => { setScope('retarget-b'); });
        expect(ref.current!.selectedImages).toHaveLength(0);

        act(() => { setScope('retarget-a'); });
        expect(ref.current!.selectedImages).toHaveLength(1);
        expect(ref.current!.selectedImages[0].name).toBe('a.jpg');
        act(() => { renderer.unmount(); });
    });
});
