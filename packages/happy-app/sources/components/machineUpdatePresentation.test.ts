import { describe, expect, it } from 'vitest';

import { machineUpdateLabel, machineUpdateSuccessMessage } from './machineUpdatePresentation';

describe('machine updater wording', () => {
    it('scopes current status to the machine service', () => {
        const label = machineUpdateLabel({ kind: 'current' });

        expect(label).toBe('Machine service up to date');
        expect(label).not.toBe('Up to date');
    });

    it('does not claim that updating the service updates the desktop app', () => {
        const message = machineUpdateSuccessMessage({
            ok: true,
            steps: ['pulled origin/main', 'rebuilt happy'],
            restarting: true,
        });

        expect(message).toContain('The machine service is restarting; live sessions stay open.');
        expect(message).not.toMatch(/relaunch|desktop|app code/i);
    });

    it('continues to surface stashed work', () => {
        const message = machineUpdateSuccessMessage({
            ok: true,
            stashRef: 'stash-sha',
            stashRestored: false,
        });

        expect(message).toContain('stash-sha');
        expect(message).toContain('git stash pop');
    });
});
