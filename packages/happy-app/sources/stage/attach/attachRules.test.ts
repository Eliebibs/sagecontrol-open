import { describe, expect, it } from 'vitest';
import { policyAcceptsFiles, remainingSlots, tileAvailability } from './attachRules';

describe('policyAcceptsFiles', () => {
    it('allows files when there is no rig policy', () => {
        expect(policyAcceptsFiles(null)).toBe(true);
        expect(policyAcceptsFiles(undefined)).toBe(true);
    });
    it('refuses files on an images-only rig', () => {
        expect(policyAcceptsFiles(['image/*'])).toBe(false);
        expect(policyAcceptsFiles(['image/png', 'image/jpeg'])).toBe(false);
        expect(policyAcceptsFiles([])).toBe(false);
    });
    it('allows files when any non-image type is declared', () => {
        expect(policyAcceptsFiles(['image/*', 'application/pdf'])).toBe(true);
        expect(policyAcceptsFiles(['*/*'])).toBe(true);
    });
});

describe('tileAvailability', () => {
    it('enables everything with room and a permissive policy', () => {
        const a = tileAvailability({ attached: 0, mediaTypes: null });
        expect(a.photos.enabled && a.camera.enabled && a.files.enabled).toBe(true);
    });
    it('disables only Files on an images-only rig, with the reason', () => {
        const a = tileAvailability({ attached: 3, mediaTypes: ['image/*'] });
        expect(a.photos.enabled).toBe(true);
        expect(a.files).toEqual({ enabled: false, reason: 'images-only' });
    });
    it('disables every tile when the message is full', () => {
        const a = tileAvailability({ attached: 20, mediaTypes: null });
        expect(a.photos).toEqual({ enabled: false, reason: 'limit-reached' });
        expect(a.files).toEqual({ enabled: false, reason: 'limit-reached' });
    });
});

describe('remainingSlots', () => {
    it('clamps at zero', () => {
        expect(remainingSlots(5)).toBe(15);
        expect(remainingSlots(25)).toBe(0);
    });
});
