// Whose things are on this device, and the one place where they leave it.
//
// `meshfolk-owner` names the person. It is written when they are signed in and goes last, so an app
// that was closed half way, or whose session ended while it was closed, clears the rest at its next
// start. When somebody counts as signed out: src/lib/sessionRules.ts.
//
// What goes: the saved lists, the queue and the crash log (clearQueryCache), every draft and choice
// (clearLocalStores), the last notification seen, the tour's memory, and a download on its way. What
// stays: Appearance, which is no account data. Somebody who never signed in keeps their own: a code
// opened as a link, the email step.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';

import { clearSharedFiles } from '@/features/settings/shareFile';
import { forgetTourDoneHere } from '@/features/tour/tourDone';
import { claimCache, clearQueryCache } from '@/lib/query';
import { forgetLastNotification } from '@/lib/realtime/feed';
import { mustForget } from '@/lib/sessionRules';
import { createSlot } from '@/lib/slot';
import { clearLocalStores } from '@/lib/store';

const slot = createSlot(Platform.OS === 'web' && typeof window === 'undefined' ? null : AsyncStorage, 'meshfolk-owner');

/** undefined: nobody has said yet, and the device has not been read. */
let owner: string | null | undefined;

/** Once, at the start, before anything shows. */
export async function readOwner(): Promise<void> {
  const saved = await slot.read().catch(() => null);
  if (owner === undefined) owner = saved;
  // The session was faster.
  else await settle(saved);
}

/**
 * `person` is signed in now; null: signed out, for sure. In memory everything of somebody else is
 * gone when this returns, and on the device when it resolves.
 */
export async function belongsTo(person: string | null): Promise<void> {
  const before = owner;
  owner = person;
  await settle(before);
}

async function settle(before: string | null | undefined): Promise<void> {
  const now = owner ?? null;
  const gone = before !== undefined && mustForget(before, now) ? forget() : null;
  claimCache(now);
  if (before === undefined || before === now) return;
  await gone;
  // The next person may be here by now.
  await slot.write(() => owner ?? null).catch(() => undefined);
}

async function forget() {
  forgetTourDoneHere();
  clearSharedFiles();
  await Promise.allSettled([clearQueryCache(), clearLocalStores(), forgetLastNotification()]);
}
