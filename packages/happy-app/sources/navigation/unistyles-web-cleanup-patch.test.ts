import fs from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const repoRoot = path.resolve(__dirname, '../../../..');

describe('react-native-unistyles web cleanup patch', () => {
    it('removes the retained HTMLElement rather than its ref wrapper', () => {
        const files = [
            'src/web/utils/createUnistylesRef.ts',
            'lib/module/web/utils/createUnistylesRef.js',
            'lib/commonjs/web/utils/createUnistylesRef.js',
        ];

        for (const file of files) {
            const content = fs.readFileSync(
                path.join(repoRoot, 'node_modules/react-native-unistyles', file),
                'utf8',
            );
            expect(content).toContain('shadowRegistry.remove(storedRef.current, classNames?.hash)');
            expect(content).not.toContain('shadowRegistry.remove(storedRef, classNames?.hash)');
        }
    });
});
