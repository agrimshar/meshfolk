import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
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

/** What prebuild writes: the Info.plist, and the app's own manifest before Gradle merges in those of the packages. */
const {
  ios: { infoPlist },
  android: {
    manifest: { manifest },
  },
} = JSON.parse(
  execFileSync('npx', ['expo', 'config', '--type', 'introspect', '--json'], {
    cwd: root,
    env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1' },
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore'],
  }),
)._internal.modResults;

describe('an Android build', () => {
  it('asks for no permission that nobody has looked at, whatever a package or a plugin brings along', () => {
    const folders = [
      ...Object.keys(json('package.json').dependencies).map((name) => `node_modules/${name}`),
      ...readdirSync(path.join(root, 'modules')).map((name) => `modules/${name}`),
    ];
    const asked = folders
      .map((folder) => path.join(root, folder, 'android/src/main/AndroidManifest.xml'))
      .filter((file) => existsSync(file))
      .flatMap((file) => [...readFileSync(file, 'utf8').matchAll(/<uses-permission[^>]*?android:name="([\w.]+)"/g)].map((m) => m[1]));
    const entries: { $: Record<string, string> }[] = manifest['uses-permission'];
    const names = (blocked: boolean) => entries.filter((e) => (e.$['tools:node'] === 'remove') === blocked).map((e) => e.$['android:name']);
    // A new one? Say why in store/privacy.md, or block it in app.json. Three more come only with Gradle,
    // for notifications: WAKE_LOCK, Firebase's RECEIVE and one that the app gives itself.
    expect([...new Set([...asked, ...names(false)])].filter((name) => !names(true).includes(name)).sort()).toEqual(
      [
        'ACCESS_NETWORK_STATE',
        'ACCESS_WIFI_STATE',
        'CAMERA',
        'INTERNET',
        'MODIFY_AUDIO_SETTINGS',
        'POST_NOTIFICATIONS',
        'RECEIVE_BOOT_COMPLETED',
        'RECORD_AUDIO',
        'USE_BIOMETRIC',
        'USE_FINGERPRINT',
        'VIBRATE',
      ].map((name) => `android.permission.${name}`),
    );
  });

  it('tells Google nothing about how the scanner is used', () => {
    const reports = 'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery';
    expect(manifest.application[0].service).toContainEqual({ $: { 'android:name': reports, 'tools:node': 'remove' } });
  });

  it('holds our own module, under the name that App lock looks for', () => {
    const module = path.join(root, 'modules/hide-screen');
    const { android } = JSON.parse(readFileSync(path.join(module, 'expo-module.config.json'), 'utf8'));
    const file = path.join(module, 'android/src/main/java', `${android.modules[0].replaceAll('.', '/')}.kt`);
    const name = /Name\("(\w+)"\)/.exec(readFileSync(file, 'utf8'))?.[1];
    expect(readFileSync(path.join(root, 'src/features/settings/lock/engine.ts'), 'utf8')).toContain(`}>('${name}')`);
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

describe('an iPhone build', () => {
  it('asks for no contacts and no location: we never read an address book, and never ask where you are', () => {
    // A new one? Say why in store/privacy.md. The photo library's says that we do not use it.
    expect(Object.keys(infoPlist).filter((key) => key.endsWith('UsageDescription')).sort()).toEqual(
      ['Camera', 'FaceID', 'Microphone', 'Motion', 'PhotoLibrary', 'SpeechRecognition'].map((name) => `NS${name}UsageDescription`),
    );
  });
});
