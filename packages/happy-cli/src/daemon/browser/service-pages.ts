import type { Page } from 'playwright-core';
import { logger } from '@/ui/logger';
import type { TabBrowser } from './service-types';
import { isAllowedUrl } from './service-utils';

export function wirePage(tab: TabBrowser, page: Page, notify: () => void, shouldRespawn: () => boolean): void {
    void page.route('**/*', (route) => {
        if (isAllowedUrl(route.request().url())) {
            void route.continue();
            return;
        }
        logger.debug(`[BROWSER] blocked non-web navigation to ${route.request().url().slice(0, 120)}`);
        void route.abort('blockedbyclient');
    }).catch(() => {  });

    const push = () => {
        if (tab.page === page) notify();
    };
    page.on('framenavigated', (frame) => { if (frame === page.mainFrame()) push(); });
    page.on('request', (request) => {
        if (tab.page !== page || !request.isNavigationRequest() || request.frame() !== page.mainFrame()) return;
        tab.loading = true;
        push();
    });
    const settled = () => { if (tab.page === page) { tab.loading = false; push(); } };
    page.on('load', settled);
    page.on('domcontentloaded', settled);
    page.on('requestfailed', (request) => {
        if (request.isNavigationRequest() && request.frame() === page.mainFrame()) settled();
    });
    page.on('close', () => {
        if (tab.page !== page) return;
        if (!shouldRespawn()) return;
        void tab.context.newPage().then((fresh) => {
            if (tab.page !== fresh) void fresh.close().catch(() => { });
        }).catch(() => { });
    });
}
