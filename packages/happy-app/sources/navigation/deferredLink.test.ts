import { beforeEach, describe, expect, it } from 'vitest';
import { hasDeferredLink, linkToRoute, stashDeferredLink, takeDeferredLink } from './deferredLink';

describe('deferredLink', () => {
    beforeEach(() => { takeDeferredLink(); });

    it('stashes and replays once', () => {
        expect(hasDeferredLink()).toBe(false);
        stashDeferredLink('sagecontrol://agent/abc');
        expect(hasDeferredLink()).toBe(true);
        expect(takeDeferredLink()).toBe('sagecontrol://agent/abc');
        expect(takeDeferredLink()).toBeNull();
    });

    it('keeps only the latest link', () => {
        stashDeferredLink('sagecontrol://inbox');
        stashDeferredLink('sagecontrol://decide/x');
        expect(takeDeferredLink()).toBe('sagecontrol://decide/x');
    });

    it('maps sagecontrol urls to routes', () => {
        expect(linkToRoute('sagecontrol://inbox')).toBe('/inbox');
        expect(linkToRoute('sagecontrol://inbox?tab=1')).toBe('/inbox?tab=1');
        expect(linkToRoute('sagecontrol://agent/abc')).toBe('/agent/abc');
        expect(linkToRoute('sagecontrol://decide/abc/')).toBe('/decide/abc');
        expect(linkToRoute('sagecontrol://new?path=%2Ftmp&machine=m1')).toBe('/new?path=%2Ftmp&machine=m1');
    });

    it('rejects foreign or empty urls', () => {
        expect(linkToRoute('https://example.com/x')).toBeNull();
        expect(linkToRoute('sagecontrol://')).toBeNull();
    });
});
