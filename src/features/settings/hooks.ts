// The Settings screen. Every word, state and action it shows.
//
// useSettingsScreen()   One model with a part for each section; a part the phone cannot do is null
//                       and its rows are not drawn. `popup` is the one that is open.
//   notifications (notificationHooks.ts), privacy (AI helper, App lock, Blocked people, Download),
//   appearance (Light, Dark, System), account (accountHooks.ts), about. Sign out acts at once; it
//   asks first ('signOut') only while something I wrote is not sent yet.
// useSuspended()        The one screen a suspended account sees (SuspendedScreen).
import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useState } from 'react';
import { Linking } from 'react-native';

import { signInMethodLine, signInProvider, type SignInProvider } from '@/features/auth/model';
import { useSession } from '@/features/auth/session';
import { isFilledIn, owner } from '@/features/legal/owner';
import { useBlockedCount } from '@/features/safety/hooks';
import { useReplayTour } from '@/features/tour/hooks';
import { nav, routes } from '@/lib/nav';
import { hasUnsent } from '@/lib/offlineQueue';
import { setThemePreference, useThemePreference } from '@/theme';
import type { ThemePreference } from '@/theme/schemePreference';

import { useSignOut } from './accountHooks';
import { useAppLockSetting, type AppLockSetting } from './lock/hooks';
import { hasPassword, onOff, settingsCopy } from './model';
import { useNotificationSection, type NotificationSection } from './notificationHooks';

export type SettingsPopup = 'break' | 'download' | 'name' | 'password' | 'signOut' | 'signOutEverywhere' | 'delete';

type Row = { label: string; press: () => void };

export type SettingsModel = {
  back: () => void;
  notifications: NotificationSection | null;
  privacy: {
    ai: Row & { value: string };
    /** null where a phone's lock cannot be asked: the web, Expo Go. */
    lock: (AppLockSetting & { label: string }) | null;
    blocked: Row & { value: string | undefined };
    download: Row;
  };
  appearance: { value: ThemePreference; set: (value: ThemePreference) => void };
  account: {
    name: Row & { value: string | undefined };
    method: { label: string; sub: string; provider: SignInProvider };
    password: Row | null;
    signOut: Row & { pending: boolean };
    signOutEverywhere: Row;
    remove: Row;
  };
  about: { rows: Row[]; replay: Row; version: string | null };
  popup: SettingsPopup | null;
  open: (popup: SettingsPopup) => void;
  closePopup: () => void;
};

export function useSettingsScreen(): SettingsModel {
  const client = useQueryClient();
  const { session, profile } = useSession();
  const [popup, setPopup] = useState<SettingsPopup | null>(null);
  const notifications = useNotificationSection();
  const lock = useAppLockSetting();
  const blocked = useBlockedCount();
  const appearance = useThemePreference();
  const out = useSignOut();
  const tour = useReplayTour();

  const user = session?.user;
  const provider = signInProvider(user);
  const method = signInMethodLine(provider);
  const version = Constants.expoConfig?.version;
  return {
    back: () => nav.back(routes.profile),
    notifications,
    privacy: {
      ai: { label: settingsCopy.aiHelper, value: onOff(profile?.ai_enabled === true), press: () => nav.push(routes.aiHelper) },
      lock: lock && { ...lock, label: settingsCopy.appLock },
      blocked: { label: settingsCopy.blocked, value: blocked ?? undefined, press: () => nav.push(routes.blocked) },
      download: { label: settingsCopy.download, press: () => setPopup('download') },
    },
    appearance: { value: appearance, set: setThemePreference },
    account: {
      name: { label: settingsCopy.firstName, value: profile?.first_name, press: () => setPopup('name') },
      method: { label: method.label, sub: user?.email ?? method.caption, provider },
      password: hasPassword(user) ? { label: settingsCopy.changePassword, press: () => setPopup('password') } : null,
      signOut: {
        label: settingsCopy.signOut,
        press: () => (hasUnsent(client) ? setPopup('signOut') : out.signOut()),
        pending: out.pending,
      },
      signOutEverywhere: { label: settingsCopy.signOutEverywhere, press: () => setPopup('signOutEverywhere') },
      remove: { label: settingsCopy.deleteAccount, press: () => setPopup('delete') },
    },
    about: {
      replay: { label: tour.label, press: tour.replay },
      rows: [
        { label: settingsCopy.help, press: () => nav.push(routes.help) },
        { label: settingsCopy.terms, press: () => nav.push(routes.terms) },
        { label: settingsCopy.privacyPolicy, press: () => nav.push(routes.privacy) },
      ],
      version: version ? settingsCopy.version(version) : null,
    },
    popup,
    open: setPopup,
    closePopup: () => setPopup(null),
  };
}

/** What a suspended account can still do: write to us, sign out, delete the account. */
export function useSuspended(): { contact: (() => void) | null; signOut: () => void; pending: boolean; deleting: boolean; setDeleting: (on: boolean) => void } {
  const [deleting, setDeleting] = useState(false);
  const out = useSignOut();
  const { helpEmail } = owner;
  return {
    contact: isFilledIn(helpEmail) ? () => void Linking.openURL(`mailto:${helpEmail}`).catch(() => undefined) : null,
    signOut: out.signOut,
    pending: out.pending,
    deleting,
    setDeleting,
  };
}
