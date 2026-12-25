// Config plugin (app.json): nothing of the app leaves an Android phone for a backup or a new phone.
//
// `allowBackup: false` in app.json ends cloud backups, and all of it up to Android 11. From Android
// 12 on, setting up a new phone from the old one copies an app's data all the same, unless rules
// say otherwise. Every place where an app keeps data is left out here: the sign-in, the saved lists
// and messages, the switches. The new phone starts at Sign in.
//
// Android has no way to say "nothing", only which places to leave out, so each one is named.
// expo-secure-store writes rules of its own, which let part of it through; app.json turns them off
// (`configureAndroidBackup`).
const fs = require('node:fs');
const path = require('node:path');

const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const NAME = 'no_transfer';
const PLACES = [
  'root', 'file', 'database', 'sharedpref', 'external',
  'device_root', 'device_file', 'device_database', 'device_sharedpref',
];

const leaveOut = (way) => [`  <${way}>`, ...PLACES.map((place) => `    <exclude domain="${place}" path="."/>`), `  </${way}>`];
const rules = [
  '<?xml version="1.0" encoding="utf-8"?>',
  '<!-- Written by scripts/with-no-transfer.js. -->',
  '<data-extraction-rules>',
  ...leaveOut('cloud-backup'),
  ...leaveOut('device-transfer'),
  '</data-extraction-rules>',
  '',
].join('\n');

module.exports = (config) =>
  withDangerousMod(
    withAndroidManifest(config, (next) => {
      const app = AndroidConfig.Manifest.getMainApplicationOrThrow(next.modResults);
      app.$['android:dataExtractionRules'] = `@xml/${NAME}`;
      return next;
    }),
    [
      'android',
      async (next) => {
        const folder = path.join(next.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'xml');
        await fs.promises.mkdir(folder, { recursive: true });
        await fs.promises.writeFile(path.join(folder, `${NAME}.xml`), rules);
        return next;
      },
    ],
  );
