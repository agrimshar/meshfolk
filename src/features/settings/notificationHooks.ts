// Notifications in Settings: this phone's permission, the three switches and "Take a break".
//
// useNotificationSection()  null where a phone cannot be told (the web, Expo Go on Android).
//   { access: 'loading' | 'ask' | 'blocked' }  one row: { label, sub, press() }
//   { access: 'granted' }                      switches { key, label, sub, on, set(on) }[], pause
//                                              { label, sub }, error
//   A switch moves at once and goes back when the server did not take it, with its line.
// useTakeABreak({ onClose }) The popup: until (words, while a break is on) or the form.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';

import { addDays, dayKey, type DayKey } from '@/components';
import { useSession } from '@/features/auth/session';
import { useNotificationAccess } from '@/features/push/hooks';
import { permissionCopy } from '@/features/push/model';
import type { NotificationSettings } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';

import {
  breakChoices,
  breakCopy,
  breakEnd,
  breakLine,
  LONGEST_BREAK_DAYS,
  onBreak,
  settingsCopy,
  untilWords,
  type BreakLength,
} from './model';

function useNotificationSettings(enabled: boolean) {
  const { status } = useSession();
  return useQuery({
    queryKey: queryKeys.notificationSettings,
    queryFn: () => api.getNotificationSettings(),
    enabled: enabled && status === 'ready',
    // Asked again each time it is shown: another phone may have changed it, and what was saved here
    // can be from the second before a change.
    staleTime: 0,
  });
}

const CHANGE = ['change-notification-settings'];

/**
 * Shows the change at once; the server's answer, or what was there before, follows. Several in a
 * row are sent one after the other, and only the last answer is shown: an earlier one does not know
 * the later changes yet, and would flip a switch back for a moment.
 */
function useChangeSettings() {
  const client = useQueryClient();
  const key = queryKeys.notificationSettings;
  return useMutation({
    mutationKey: CHANGE,
    scope: { id: CHANGE[0] },
    mutationFn: (changes: Partial<NotificationSettings>) => api.setNotificationSettings(changes),
    onMutate: async (changes) => {
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<NotificationSettings>(key);
      if (before) client.setQueryData<NotificationSettings>(key, { ...before, ...changes });
      return before;
    },
    onError: (_error, changes, before) => {
      const now = client.getQueryData<NotificationSettings>(key);
      if (before && now) client.setQueryData<NotificationSettings>(key, { ...now, ...only(before, changes) });
    },
    onSuccess: (settings) => {
      if (client.isMutating({ mutationKey: CHANGE }) <= 1) client.setQueryData(key, settings);
    },
  });
}

/** What the changed settings were before. */
function only(before: NotificationSettings, changes: Partial<NotificationSettings>): Partial<NotificationSettings> {
  return Object.fromEntries(Object.entries(before).filter(([name]) => name in changes));
}

type SwitchKey = 'introductions' | 'messages' | 'reminders';
const SWITCHES: readonly { key: SwitchKey; label: string; sub?: string }[] = [
  { key: 'introductions', ...settingsCopy.introductions },
  { key: 'messages', ...settingsCopy.messages },
  { key: 'reminders', ...settingsCopy.reminders },
];

export type NotificationSection =
  | { access: 'loading' }
  | { access: 'ask' | 'blocked'; label: string; sub: string; press: () => void }
  | {
      access: 'granted';
      switches: { key: SwitchKey; label: string; sub?: string; on: boolean; disabled: boolean; set: (on: boolean) => void }[];
      pause: { label: string; sub: string; disabled: boolean };
      /** A switch that did not go through, or settings that did not load. */
      error: string | null;
    };

export function useNotificationSection(): NotificationSection | null {
  const { access, request, openSettings } = useNotificationAccess();
  const settings = useNotificationSettings(access === 'granted');
  const change = useChangeSettings();
  if (access === 'none') return null;
  if (access === 'loading') return { access };
  if (access === 'ask') return { access, ...permissionCopy.ask, press: request };
  if (access === 'blocked') return { access, ...permissionCopy.blocked, press: openSettings };
  const now = settings.data;
  return {
    access,
    switches: SWITCHES.map((row) => ({
      ...row,
      on: now?.[row.key] ?? true,
      disabled: !now,
      set: (on) => change.mutate({ [row.key]: on }),
    })),
    pause: { label: settingsCopy.takeABreak.label, sub: breakLine(now, new Date()), disabled: !now },
    error: change.error ? errorText(change.error, 'profile') : !now && settings.isError ? errorText(settings.error, 'load') : null,
  };
}

export type TakeABreakModel = {
  title: string;
  body: string;
  /** null while a break is on: there is only "End the break". */
  form: {
    question: string;
    choices: ReturnType<typeof breakChoices>;
    length: BreakLength;
    setLength: (length: BreakLength) => void;
    /** The month to pick from, with the last choice. */
    date: { value: DayKey | null; set: (day: DayKey) => void; min: DayKey; max: DayKey } | null;
  } | null;
  actionLabel: string;
  canAct: boolean;
  act: () => void;
  keepLabel: string | null;
  pending: boolean;
  error: string | null;
};

export function useTakeABreak({ onClose }: { onClose: () => void }): TakeABreakModel {
  // The time the popup opened: what it says is what it does.
  const [now] = useState(() => new Date());
  const [length, setLength] = useState<BreakLength>('day');
  const [day, setDay] = useState<DayKey | null>(null);
  const settings = useNotificationSettings(true);
  const change = useChangeSettings();
  const [until] = useState(() => onBreak(settings.data, now));
  const end = breakEnd(length, day, now);
  const today = dayKey(now);

  const set = (paused_until: string | null) => {
    if (!change.isPending) change.mutate({ paused_until }, { onSuccess: onClose });
  };
  return {
    title: until ? breakCopy.onTitle : breakCopy.title,
    body: until ? breakCopy.onBody(untilWords(until, now)) : breakCopy.body,
    form: until
      ? null
      : {
          question: breakCopy.question,
          choices: breakChoices(day, now),
          length,
          setLength,
          date:
            length === 'date'
              ? { value: day, set: setDay, min: addDays(today, 1), max: addDays(today, LONGEST_BREAK_DAYS) }
              : null,
        },
    actionLabel: until ? breakCopy.end : breakCopy.start,
    canAct: Boolean(until || end),
    act: () => (until ? set(null) : end ? set(end.toISOString()) : undefined),
    keepLabel: until ? breakCopy.keep : null,
    pending: change.isPending,
    error: change.error ? errorText(change.error, 'profile') : null,
  };
}
