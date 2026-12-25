import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { themeBootScript, webGround } from '@/theme/web';

import { contentSecurityPolicy, inlineScripts, webHeaders } from '../../scripts/web-headers';

const root = path.resolve(__dirname, '../..');
const sha256 = (text: string) => `sha256-${createHash('sha256').update(text).digest('base64')}`;
const json = (file: string) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));

const policy = Object.fromEntries(
  contentSecurityPolicy({ supabaseUrl: 'https://project.supabase.co/' })
    .split('; ')
    .map((part) => [part.split(' ')[0], part.split(' ').slice(1)]),
);

describe('the headers of the web build', () => {
  it('allow the theme script by its hash (changed the script? put the new hash into scripts/web-headers.js)', () => {
    expect(inlineScripts.themeBoot).toBe(sha256(themeBootScript));
  });

  it('allow no other inline script and no eval', () => {
    expect(policy['script-src']).toEqual(["'self'", "'wasm-unsafe-eval'", `'${inlineScripts.themeBoot}'`, `'${inlineScripts.hydrate}'`]);
    expect(policy['default-src']).toEqual(["'none'"]);
  });

  it('let the app reach its own Supabase project, over https and websockets, and nothing else', () => {
    expect(policy['connect-src']).toEqual(["'self'", 'https://project.supabase.co', 'wss://project.supabase.co']);
    expect(contentSecurityPolicy({ supabaseUrl: 'http://127.0.0.1:55321' })).toContain("connect-src 'self' http://127.0.0.1:55321 ws://127.0.0.1:55321;");
    expect(contentSecurityPolicy()).toContain("connect-src 'self';");
  });

  it('refuse frames, keep addresses private and stop type guessing', () => {
    const headers = webHeaders({ supabaseUrl: 'https://project.supabase.co' });
    expect(policy['frame-ancestors']).toEqual(["'none'"]);
    expect(headers['Referrer-Policy']).toBe('no-referrer');
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Permissions-Policy']).toContain('camera=(self), microphone=(self), geolocation=()');
  });
});

describe('the shipped web build', () => {
  it('keeps every screen in one bundle, so none has to be fetched offline or after a deploy', () => {
    const config = () => execFileSync('node', ['-p', "JSON.stringify(require('./app.config.js')({ config: require('./app.json').expo }))"], {
      cwd: root,
      env: { ...process.env, MESHFOLK_WEB_BUILD: '1' },
      encoding: 'utf8',
    });
    const router = JSON.parse(config()).plugins.find((plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-router');
    expect(router[1]).toMatchObject({ asyncRoutes: false, apiRoutes: true });
  });
});

describe('the paper grain', () => {
  it('has the same picture under both names: the web export asks for the one without @2x', () => {
    const picture = (name: string) => readFileSync(path.join(root, 'assets/paper', name));
    expect(picture('grain.png').equals(picture('grain@2x.png'))).toBe(true);
  });
});

describe('the QR decoder of Scan', () => {
  it('is the file of the installed package (cp node_modules/zxing-wasm/dist/reader/zxing_reader.wasm public/scan/)', () => {
    const ours = readFileSync(path.join(root, 'public/scan/zxing_reader.wasm'));
    expect(ours.equals(readFileSync(path.join(root, 'node_modules/zxing-wasm/dist/reader/zxing_reader.wasm')))).toBe(true);
  });
});

describe('the web app on a home screen', () => {
  const manifest = json('public/manifest.webmanifest');

  it('has the ground of the app', () => {
    expect([manifest.background_color, manifest.theme_color]).toEqual([webGround.light, webGround.light]);
  });

  it('names icons that exist', () => {
    for (const icon of manifest.icons) expect(readFileSync(path.join(root, 'public', icon.src)).length).toBeGreaterThan(0);
  });
});

describe('links that open the installed app', () => {
  const app = json('app.json').expo;

  it('are the same places on both platforms', () => {
    const { appIDs, components } = json('public/.well-known/apple-app-site-association').applinks.details[0];
    const ios = components.map((c: { '/': string }) => c['/'].replace(/\*$/, ''));
    const android = app.android.intentFilters[0].data.map((d: { pathPrefix?: string; path?: string }) => d.pathPrefix ?? d.path);
    expect(ios).toEqual(['/c/', '/chat/', '/person/', '/inbox']);
    expect(android).toEqual(ios);
    expect(app.android.intentFilters[0].autoVerify).toBe(true);
    expect(appIDs[0]).toMatch(new RegExp(`\\.${app.ios.bundleIdentifier}$`));
    expect(json('public/.well-known/assetlinks.json')[0].target.package_name).toBe(app.android.package);
  });

  it('keep the device copy of the app out of Android backups', () => {
    expect(app.android.allowBackup).toBe(false);
  });
});
