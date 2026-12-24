// Notifications on iOS and Android, through expo-notifications. null where pushes cannot arrive:
// a build without the module, Expo Go on Android (the module throws there) and an Android build
// without its Firebase file (app.config.js: the phone would get no address, while the switches said
// "on"). Every feature that needs them hides itself when `pushEngine` is null.
//
// The module is loaded on first use, never at the top: importing it fails in a build without it.
import type * as NotificationsModule from 'expo-notifications';
import { requireOptionalNativeModule } from 'expo';
import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';

import { isExpoGo } from '@/lib/platform';

import { hasFirebase } from './model';
import type { PushEngine, PushPermission } from './types';

/** One Android channel for everything: the app's own switches say more than the phone's could. */
const CHANNEL = 'default';

function available(): boolean {
  if (Platform.OS === 'android') {
    const build = requireOptionalNativeModule<{ manifest?: unknown }>('ExponentConstants');
    if (isExpoGo || !hasFirebase(build?.manifest)) return false;
  }
  return Boolean(requireOptionalNativeModule('ExpoPushTokenManager') && requireOptionalNativeModule('ExpoNotificationPermissionsModule'));
}

const projectId = (): string | undefined =>
  (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;

function createEngine(): PushEngine {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const module = require('expo-notifications') as typeof NotificationsModule;

  const read = ({ granted, status, canAskAgain }: NotificationsModule.NotificationPermissionsStatus): PushPermission =>
    granted ? 'granted' : status === 'undetermined' || canAskAgain ? 'ask' : 'blocked';
  const dataOf = (n: NotificationsModule.Notification): unknown => n.request.content.data;
  /** Android 13 asks its question only once a channel exists, and Expo sends to the app's default one (app.json). */
  const makeChannel = async () => {
    if (Platform.OS !== 'android') return;
    await module.setNotificationChannelAsync(CHANNEL, { name: 'Notifications', importance: module.AndroidImportance.DEFAULT });
  };

  return {
    platform: Platform.OS === 'ios' ? 'ios' : 'android',
    permission: async () => read(await module.getPermissionsAsync()),
    async request() {
      await makeChannel();
      return read(await module.requestPermissionsAsync({ ios: { allowAlert: true, allowSound: true, allowBadge: false } }));
    },
    async token() {
      await makeChannel();
      return (await module.getExpoPushTokenAsync({ projectId: projectId() })).data;
    },
    async forget() {
      await Promise.all([module.unregisterForNotificationsAsync(), module.dismissAllNotificationsAsync()]);
    },
    onNewToken(listener) {
      // Asking for the token sends this event too (always on Android), with the token we just got:
      // only another one is news, or registering would go round for ever.
      let known: string | null = null;
      const subscription = module.addPushTokenListener(({ data }) => {
        const next = JSON.stringify(data);
        const changed = known !== null && known !== next;
        known = next;
        if (changed) listener();
      });
      return () => subscription.remove();
    },
    onTap(listener) {
      const seen = (response: NotificationsModule.NotificationResponse | null) => {
        if (response?.actionIdentifier !== module.DEFAULT_ACTION_IDENTIFIER) return;
        module.clearLastNotificationResponse();
        listener(dataOf(response.notification));
      };
      seen(module.getLastNotificationResponse());
      const subscription = module.addNotificationResponseReceivedListener(seen);
      return () => subscription.remove();
    },
    showWhileOpen(decide) {
      module.setNotificationHandler({
        handleNotification: async (notification) => {
          const show = decide(dataOf(notification));
          return { shouldShowBanner: show, shouldShowList: show, shouldPlaySound: show, shouldSetBadge: false };
        },
      });
    },
    async clear(matches) {
      const shown = await module.getPresentedNotificationsAsync();
      await Promise.all(shown.filter((n) => matches(dataOf(n))).map((n) => module.dismissNotificationAsync(n.request.identifier)));
    },
    openSettings: () => void Linking.openSettings(),
  };
}

export const pushEngine: PushEngine | null = available() ? createEngine() : null;
