import { describe, expect, it } from 'vitest';
import { createCipheriv, createHash, pbkdf2Sync } from 'node:crypto';

import { cookieKey, decryptChromiumCookie, mergeStorageState } from './browserImportCookies';

describe('browser cookie import', () => {
  it('keys cookies by name, domain, and path', () => {
    expect(cookieKey({ name: 'sid', domain: '.example.com', path: '/' }))
      .toBe('["sid",".example.com","/"]');
  });

  it('lets imported cookies replace matching existing cookies without dropping origins', () => {
    const current = {
      cookies: [{
        name: 'sid', value: 'old', domain: '.example.com', path: '/', expires: -1,
        httpOnly: true, secure: true, sameSite: 'Lax' as const,
      }],
      origins: [{ origin: 'https://example.com', localStorage: [] }],
    };
    const imported = [{
      name: 'sid', value: 'new', domain: '.example.com', path: '/', expires: 100,
      httpOnly: true, secure: true, sameSite: 'None' as const,
    }];
    const merged = mergeStorageState(current, imported);
    expect(merged.cookies).toHaveLength(1);
    expect(merged.cookies[0].value).toBe('new');
    expect(merged.origins).toEqual(current.origins);
  });

  it('rejects unsupported Chromium encryption prefixes', () => {
    expect(decryptChromiumCookie(Buffer.from('v20secret').toString('hex'), '.example.com', 'key', 24)).toBeNull();
  });

  it('decrypts a version-24 Chromium cookie with its host binding', () => {
    const host = '.example.com';
    const password = 'safe-storage-test';
    const key = pbkdf2Sync(password, 'saltysalt', 1003, 16, 'sha1');
    const cipher = createCipheriv('aes-128-cbc', key, Buffer.alloc(16, 0x20));
    const plaintext = Buffer.concat([
      createHash('sha256').update(host).digest(),
      Buffer.from('session-value'),
    ]);
    const encrypted = Buffer.concat([
      Buffer.from('v10'),
      cipher.update(plaintext),
      cipher.final(),
    ]);
    expect(decryptChromiumCookie(encrypted.toString('hex'), host, password, 24))
      .toBe('session-value');
  });
});
