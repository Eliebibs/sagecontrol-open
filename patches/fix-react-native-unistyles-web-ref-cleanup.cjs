const fs = require('fs');
const path = require('path');

const roots = [
    path.resolve(__dirname, '..', 'node_modules', 'react-native-unistyles'),
    path.resolve(__dirname, '..', 'packages', 'happy-app', 'node_modules', 'react-native-unistyles'),
];

const files = [
    'src/web/utils/createUnistylesRef.ts',
    'lib/module/web/utils/createUnistylesRef.js',
    'lib/commonjs/web/utils/createUnistylesRef.js',
];

let patched = 0;

for (const root of roots) {
    for (const file of files) {
        const filePath = path.join(root, file);
        if (!fs.existsSync(filePath)) continue;

        const content = fs.readFileSync(filePath, 'utf8');
        const fixed = content.replace(
            'shadowRegistry.remove(storedRef, classNames?.hash)',
            'shadowRegistry.remove(storedRef.current, classNames?.hash)',
        );

        if (fixed !== content) {
            fs.writeFileSync(filePath, fixed, 'utf8');
            patched += 1;
        }
    }
}

if (patched > 0) {
    console.log(`[patch] Fixed react-native-unistyles web ref cleanup (${patched} file(s))`);
}
