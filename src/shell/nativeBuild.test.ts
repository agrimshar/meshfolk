import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
const json = (file: string) => JSON.parse(readFileSync(path.join(root, file), 'utf8'));
const { expo } = json('app.json');

/** The app config as a build sees it. */
const configWith = (env: Record<string, string>) =>
  JSON.parse(
    execFileSync('node', ['-p', "JSON.stringify(require('./app.config.js')({ config: require('./app.json').expo }))"], {
      cwd: root,
      env: { ...process.env, GOOGLE_SERVICES_JSON: '', ...env },
      encoding: 'utf8',
    }),
  );

describe('an Android build', () => {
  it('asks for no permission that nobody has looked at, whatever a package brings along', () => {
    const asked = Object.keys(json('package.json').dependencies)
      .map((name) => path.join(root, 'node_modules', name, 'android/src/main/AndroidManifest.xml'))
      .filter((file) => existsSync(file))
      .flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/<uses-permission[^>]*?"android\.permission\.(\w+)"/g)].map((m) => m[1]));
    const blocked: string[] = expo.android.blockedPermissions.map((name: string) => name.replace('android.permission.', ''));
    // A new one? Say why in store/privacy.md, or block it in app.json.
    expect([...new Set(asked)].filter((name) => !blocked.includes(name)).sort()).toEqual([
      'ACCESS_NETWORK_STATE',
      'ACCESS_WIFI_STATE',
      'CAMERA',
      // expo-screen-capture (App lock) registers for screenshots at every start, and without this it crashes.
      'DETECT_SCREEN_CAPTURE',
      'INTERNET',
      'MODIFY_AUDIO_SETTINGS',
      'POST_NOTIFICATIONS',
      'RECEIVE_BOOT_COMPLETED',
      'USE_BIOMETRIC',
      'USE_FINGERPRINT',
      'VIBRATE',
    ]);
  });

  it('lets nothing go to a backup or to a new phone', () => {
    expect(expo.android.allowBackup).toBe(false);
    expect(expo.plugins).toContain('./scripts/with-no-transfer');
    const store = expo.plugins.find((plugin: unknown) => Array.isArray(plugin) && plugin[0] === 'expo-secure-store');
    expect(store[1].configureAndroidBackup).toBe(false);
  });

  it('holds the Firebase file when the build has one', () => {
    expect(configWith({}).android.googleServicesFile).toBeUndefined();
    expect(configWith({ GOOGLE_SERVICES_JSON: '/build/google-services.json' }).android).toMatchObject({
      package: expo.android.package,
      googleServicesFile: '/build/google-services.json',
    });
  });
});
