import {
  type AppNotification,
  appNotification,
  appNotifications,
  type ListNotificationsOptions,
  type NotificationSettings,
  notificationSettings,
  type PushPlatform,
} from '../contract/notifications.ts';
import type { Unsubscribe } from '../contract/realtime.ts';
import { nothing } from '../contract/schema.ts';
import { type ApiContext, clampLimit, columnsOf, unwrap } from './context.ts';
import type { Live } from './live.ts';

const NOTIFICATION_COLUMNS = columnsOf(appNotification);

/** My notifications, and pushes to my phones. */
export function notificationsApi({ client }: ApiContext) {
  return {
    /** Signed in. My notifications, oldest first (after_id for catching up; else the latest). (Direct read.) */
    async listNotifications(options: ListNotificationsOptions = {}): Promise<AppNotification[]> {
      const limit = clampLimit(options.limit);
      if (options.after_id !== undefined) {
        return unwrap(
          'notifications',
          appNotifications,
          client
            .from('notifications')
            .select(NOTIFICATION_COLUMNS)
            .gt('id', options.after_id)
            .order('id', { ascending: true })
            .limit(limit),
        );
      }
      const latest = await unwrap(
        'notifications',
        appNotifications,
        client.from('notifications').select(NOTIFICATION_COLUMNS).order('id', { ascending: false }).limit(limit),
      );
      return latest.reverse();
    },

    /**
     * Onboarded. This phone may be told when the app is closed. `token` is Expo's
     * ("ExponentPushToken[...]"). Call it after every sign-in and at every start: the token goes
     * with the session it was sent in. It moves a token that was someone else's to me, and keeps my
     * 10 newest phones.
     */
    async registerPushToken(token: string, platform: PushPlatform): Promise<void> {
      await unwrap('register_push_token', nothing, client.rpc('register_push_token', { p_token: token, p_platform: platform }));
    },

    /** Signed in. This phone is told nothing more. A session that ends takes its token with it. */
    async unregisterPushToken(token: string): Promise<void> {
      await unwrap('unregister_push_token', nothing, client.rpc('unregister_push_token', { p_token: token }));
    },

    /** Onboarded. */
    async getNotificationSettings(): Promise<NotificationSettings> {
      return unwrap('get_notification_settings', notificationSettings, client.rpc('get_notification_settings'));
    },

    /**
     * Onboarded. Changes only the fields given and returns them all. paused_until: at most 366
     * days ahead, as ISO 8601 with a zone; null or a past time ends the break.
     */
    async setNotificationSettings(changes: Partial<NotificationSettings>): Promise<NotificationSettings> {
      return unwrap(
        'set_notification_settings',
        notificationSettings,
        client.rpc('set_notification_settings', { p_settings: changes }),
      );
    },
  };
}

/** Live notifications: api.realtime.onNotification. */
export function notificationsRealtime(live: Live) {
  return {
    /** Signed in. Calls back for each new notification of mine. Resolves once listening. */
    async onNotification(handler: (notification: AppNotification) => void): Promise<Unsubscribe> {
      return live.on('notification', appNotification, handler);
    },
  };
}
