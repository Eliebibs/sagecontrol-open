const { execFileSync } = require('node:child_process');
const { rmSync, writeFileSync } = require('node:fs');
const path = require('node:path');

function desktopBuildEnvironment(variant, inherited = process.env) {
    if (!['production', 'development', 'preview'].includes(variant)) {
        throw new Error(`Unknown desktop variant: ${variant}`);
    }
    const env = { ...inherited, APP_ENV: variant };
    for (const name of Object.keys(env)) {
        if (/^(https?|all)_proxy$/i.test(name)) delete env[name];
    }
    if (variant === 'production') {
        env.EXPO_NO_DOTENV = '1';
        const relay = inherited.SAGECONTROL_RELAY_URL;
        if (!relay) throw new Error('Set SAGECONTROL_RELAY_URL to your relay before a production desktop build');
        env.EXPO_PUBLIC_HAPPY_SERVER_URL = relay;
        env.EXPO_PUBLIC_SERVER_URL = relay;
        env.EXPO_PUBLIC_DEV_AUTOLOGIN = '0';
        delete env.EXPO_PUBLIC_DEV_TOKEN;
        delete env.EXPO_PUBLIC_DEV_SECRET;
    }
    return env;
}

function exportDesktop(variant) {
    const cwd = path.resolve(__dirname, '..');
    const env = desktopBuildEnvironment(variant);
    const sha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
    const buildId = `${sha}-${Math.floor(Date.now() / 1000)}`;
    env.EXPO_PUBLIC_BUILD_ID = buildId;
    writeFileSync(path.join(cwd, 'src-tauri/build-id'), buildId);
    rmSync(path.join(cwd, 'dist'), { recursive: true, force: true });
    execFileSync('pnpm', ['exec', 'expo', 'export', '--platform', 'web', '--output-dir', 'dist', '--clear'], {
        cwd, env, stdio: 'inherit',
    });
}

module.exports = { desktopBuildEnvironment };
if (require.main === module) exportDesktop(process.argv[2]);
