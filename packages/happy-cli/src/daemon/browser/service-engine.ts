import { chromium, type Browser } from 'playwright-core';
import { BROWSER_DEVICE_SCALE } from '@slopus/happy-wire';
import { logger } from '@/ui/logger';

export async function launchBrowser(): Promise<Browser> {
    const headful = process.env.SAGE_BROWSER_HEADFUL === '1';
    const launchArgs = [
        `--force-device-scale-factor=${BROWSER_DEVICE_SCALE}`,
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-session-crashed-bubble',
        '--hide-crash-restore-bubble',
    ];
    logger.debug(`[BROWSER] launching shared Chromium (system Chrome, ${headful ? 'HEADFUL — window will be visible' : 'headless'})`);
    let browser: Browser;
    try {
        browser = await chromium.launch({
            channel: 'chrome',
            headless: !headful,
            args: launchArgs,
        });
    } catch (error) {
        logger.debug(`[BROWSER] system Chrome failed to launch, falling back to bundled Chromium: ${error instanceof Error ? error.message.split('\n')[0] : error}`);
        browser = await chromium.launch({
            headless: !headful,
            args: launchArgs,
        });
    }
        return browser;
}
