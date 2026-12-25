// Config plugin (app.json): leaves out of the Android app what its libraries bring along and meshfolk
// never uses. Gradle merges it in from their own manifests, so package.json does not show it.
//
// - Reports to Google. ML Kit, which reads the codes in Scan, tells Google how it is used, and on what
//   phone. It finds the address in this one service; without it every report is dropped. The Privacy
//   Policy says that the app contains no analytics: this keeps it true on Android.
// - Permissions. A number on the app's icon asks for its own at each maker of launchers
//   (ShortcutBadger in expo-notifications; ours never shows one), and expo-application for what sent
//   the person to the store. The other permissions we block are in app.json.
const { AndroidConfig, withAndroidManifest } = require('expo/config-plugins');

const REPORTS = 'com.google.android.datatransport.runtime.backends.TransportBackendDiscovery';
const PERMISSIONS = [
  'android.permission.READ_APP_BADGE',
  'com.anddoes.launcher.permission.UPDATE_COUNT',
  'com.google.android.finsky.permission.BIND_GET_INSTALL_REFERRER_SERVICE',
  'com.htc.launcher.permission.READ_SETTINGS',
  'com.htc.launcher.permission.UPDATE_SHORTCUT',
  'com.huawei.android.launcher.permission.CHANGE_BADGE',
  'com.huawei.android.launcher.permission.READ_SETTINGS',
  'com.huawei.android.launcher.permission.WRITE_SETTINGS',
  'com.majeur.launcher.permission.UPDATE_BADGE',
  'com.oppo.launcher.permission.READ_SETTINGS',
  'com.oppo.launcher.permission.WRITE_SETTINGS',
  'com.sec.android.provider.badge.permission.READ',
  'com.sec.android.provider.badge.permission.WRITE',
  'com.sonyericsson.home.permission.BROADCAST_BADGE',
  'com.sonymobile.home.permission.PROVIDER_INSERT_BADGE',
  'me.everything.badger.permission.BADGE_COUNT_READ',
  'me.everything.badger.permission.BADGE_COUNT_WRITE',
];

const leaveOut = (name) => ({ $: { 'android:name': name, 'tools:node': 'remove' } });

module.exports = (config) =>
  withAndroidManifest(config, (next) => {
    const { manifest } = AndroidConfig.Manifest.ensureToolsAvailable(next.modResults);
    manifest['uses-permission'].push(...PERMISSIONS.map(leaveOut));
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(next.modResults);
    app.service = [...(app.service ?? []), leaveOut(REPORTS)];
    return next;
  });
