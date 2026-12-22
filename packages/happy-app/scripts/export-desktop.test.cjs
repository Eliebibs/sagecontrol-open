const assert = require('node:assert/strict');
const { test } = require('node:test');
const { desktopBuildEnvironment } = require('./export-desktop.cjs');

test('production ignores inherited dev relay, autologin and proxy settings', () => {
    const inherited = {
        SAGECONTROL_RELAY_URL: 'https://relay.example',
        APP_ENV: 'development',
        EXPO_PUBLIC_HAPPY_SERVER_URL: 'http://localhost:57730',
        EXPO_PUBLIC_SERVER_URL: 'http://localhost:57730',
        EXPO_PUBLIC_DEV_AUTOLOGIN: '1',
        EXPO_PUBLIC_DEV_TOKEN: 'test-token',
        EXPO_PUBLIC_DEV_SECRET: 'test-secret',
        HTTPS_PROXY: 'http://localhost:1234',
        http_proxy: 'http://localhost:1234',
        ALL_PROXY: 'http://localhost:1234',
        EXPO_PUBLIC_FEEDBACK_URL: 'https://feedback.example',
    };
    const env = desktopBuildEnvironment('production', inherited);
    assert.equal(env.APP_ENV, 'production');
    assert.equal(env.EXPO_NO_DOTENV, '1');
    assert.equal(env.EXPO_PUBLIC_HAPPY_SERVER_URL, 'https://relay.example');
    assert.equal(env.EXPO_PUBLIC_SERVER_URL, env.EXPO_PUBLIC_HAPPY_SERVER_URL);
    assert.equal(env.EXPO_PUBLIC_DEV_AUTOLOGIN, '0');
    for (const key of ['EXPO_PUBLIC_DEV_TOKEN', 'EXPO_PUBLIC_DEV_SECRET', 'HTTPS_PROXY', 'http_proxy', 'ALL_PROXY']) {
        assert.equal(env[key], undefined);
    }
    assert.equal(env.EXPO_PUBLIC_FEEDBACK_URL, inherited.EXPO_PUBLIC_FEEDBACK_URL);
    assert.equal(inherited.APP_ENV, 'development');
});

test('isolated dev and preview builds retain their selected relay', () => {
    for (const variant of ['development', 'preview']) {
        const env = desktopBuildEnvironment(variant, { EXPO_PUBLIC_HAPPY_SERVER_URL: 'http://localhost:57730' });
        assert.equal(env.APP_ENV, variant);
        assert.equal(env.EXPO_PUBLIC_HAPPY_SERVER_URL, 'http://localhost:57730');
    }
});

test('a production build needs a relay', () => {
    assert.throws(() => desktopBuildEnvironment('production', {}), /SAGECONTROL_RELAY_URL/);
});

test('unknown variants fail before exporting', () => {
    assert.throws(() => desktopBuildEnvironment('prod'), /Unknown desktop variant/);
});
