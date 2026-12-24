// Settings: every word and every decision of the screen and its popups. No React here.
import { isFilledIn, owner, reportCopyDays } from '@/features/legal/owner';
import type { NotificationSettings } from '@/lib/api.types';
import { calendarDaysAgo, clockSpoken, dayAhead, DAY, laterSpoken, tidy } from '@/lib/format';
import type { ThemePreference } from '@/theme/schemePreference';

export const settingsCopy = {
  title: 'Settings',
  back: 'Back',
  sections: {
    notifications: 'Notifications',
    privacy: 'Privacy and data',
    appearance: 'Appearance',
    account: 'Account',
    about: 'About',
  },
  introductions: { label: 'Introductions', sub: 'Asks, answers and people who scanned your code' },
  messages: { label: 'Messages' },
  reminders: { label: 'Reminders', sub: 'When your time to answer is nearly over' },
  takeABreak: { label: 'Take a break', sub: 'Pause all of these for a while' },
  lockScreen: 'A lock screen never shows a name or a message.',
  aiHelper: 'AI helper',
  appLock: 'App lock',
  blocked: 'Blocked people',
  download: 'Download my data',
  firstName: 'First name',
  changePassword: 'Change password',
  signOut: 'Sign out',
  signOutEverywhere: 'Sign out everywhere',
  deleteAccount: 'Delete account',
  help: 'Help and contact',
  terms: 'Terms',
  privacyPolicy: 'Privacy Policy',
  version: (version: string) => `meshfolk ${version}`,
} as const;

/** Appearance: Light, Dark, System, in this order. */
export const appearanceSegments = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'system', label: 'System' },
] as const satisfies readonly { key: ThemePreference; label: string }[];

export const onOff = (on: boolean) => (on ? 'On' : 'Off');

/** A count at the end of a row; nothing for nobody. */
export const countValue = (count: number | undefined) => (count ? String(count) : undefined);

// ── Take a break ───────────────────────────────────────────────────────────────────────────

export type BreakLength = 'day' | 'week' | 'date';

/** A break until a day ends in the morning of that day: nothing buzzes at midnight. */
export const BREAK_ENDS_AT_HOUR = 8;
/** The server takes at most 366 days. */
export const LONGEST_BREAK_DAYS = 365;

export const breakCopy = {
  title: 'Take a break',
  body: 'Your phone stays quiet. Nobody else can tell, and requests still close on time.',
  question: 'How long',
  start: 'Start the break',
  onTitle: 'You are on a break',
  onBody: (until: string) => `Your phone stays quiet ${until}. Nobody else can tell, and requests still close on time.`,
  end: 'End the break',
  keep: 'Keep it',
} as const;

/** Is a break on now? An end that has passed is no break. */
export function onBreak(settings: Pick<NotificationSettings, 'paused_until'> | undefined, now: Date): string | null {
  const until = settings?.paused_until ?? null;
  return until !== null && new Date(until).getTime() > now.getTime() ? until : null;
}

/** "until tomorrow", "until Thursday", "until Jan 3"; on the last day the time: "until 5:20 PM". */
export function untilWords(until: string, now: Date): string {
  return calendarDaysAgo(until, now) === 0 ? `until ${clockSpoken(until)}` : `until ${dayAhead(until, now)}`;
}

/** Under "Take a break": what it does, or while one is on until when: "Quiet until Thursday". */
export function breakLine(settings: Pick<NotificationSettings, 'paused_until'> | undefined, now: Date): string {
  const until = onBreak(settings, now);
  return until ? `Quiet ${untilWords(until, now)}` : settingsCopy.takeABreak.sub;
}

/** When a break of this length ends. `day` is a local day such as "2026-12-28". null: no day picked yet. */
export function breakEnd(length: BreakLength, day: string | null, now: Date): Date | null {
  if (length === 'day') return new Date(now.getTime() + DAY);
  if (length === 'week') return new Date(now.getTime() + 7 * DAY);
  if (!day) return null;
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date, BREAK_ENDS_AT_HOUR);
}

/** The three choices, each with the moment it ends, the last once a day is picked: "Until 8:00 AM Jan 3". */
export function breakChoices(day: string | null, now: Date): { key: BreakLength; label: string; description?: string }[] {
  const choice = (key: BreakLength, label: string) => {
    const end = breakEnd(key, day, now);
    return { key, label, description: end ? `Until ${laterSpoken(end, now)}` : undefined };
  };
  return [choice('day', 'A day'), choice('week', 'A week'), choice('date', 'Until a day I pick')];
}

// ── AI helper ──────────────────────────────────────────────────────────────────────────────

/** What the screen says. Every line is true to supabase/functions/ai and the Privacy Policy. */
export const aiCopy = {
  title: 'AI helper',
  back: 'Back to Settings',
  lead: 'It suggests tags, finds the tags behind a search and drafts an ask or a note. You read and send every word yourself.',
  switchLabel: 'Use the AI helper',
  without: 'Everything in meshfolk works without it.',
  sentTitle: 'What is sent',
  sent: [
    { when: 'You write or say your sentence', what: 'What you wrote or said.' },
    { when: 'You search', what: 'Your words, and the tags of people up to two steps away, without names.' },
    { when: 'You ask for help', what: 'Your ask, and the first name of your connection.' },
    { when: 'You introduce someone', what: 'The ask and both first names, only if the person who asked uses the helper too.' },
  ],
  neverTitle: 'What never is',
  never: 'Your chats, your private lines, your picture, your email address, and who knows whom.',
  toTitle: 'Who gets it',
  to: 'meshfolk sends it to OpenRouter, a service that passes it to an AI model provider. meshfolk keeps neither the request nor the answer.',
  policy: 'Read the Privacy Policy',
} as const;

// ── Download my data ───────────────────────────────────────────────────────────────────────

export const downloadCopy = {
  title: 'Download my data',
  body: 'What you wrote, who is in your network, when you met and how the app is set. Not what others wrote to you: that is theirs.',
  prepare: 'Get my data',
  readyTitle: 'Your data is ready',
  readyBody: 'It holds private lines and messages. Keep it somewhere only you can open.',
  page: 'Save a page to read',
  file: 'Save a file for other apps',
  /** The phone could not open its share sheet, or the browser could not save. */
  failed: "The file didn't save. Try again.",
} as const;

export type ExportFormat = 'page' | 'file';

/** "meshfolk-data-2026-12-24.html": the day it was made, on this phone. */
export function exportFileName(format: ExportFormat, day: string): string {
  return `meshfolk-data-${day}.${format === 'page' ? 'html' : 'json'}`;
}

// ── Account ────────────────────────────────────────────────────────────────────────────────

export const nameCopy = {
  title: 'Change first name',
  body: 'Your connections see the new one everywhere, also in the chats you share. You can change it 3 times in 30 days.',
  save: 'Save name',
  done: 'Name changed.',
} as const;

/** What "Save name" does with what is in the field. The old name again costs none of the 3 changes. */
export function nameChange(current: string, typed: string): { save: string } | 'missing' | 'same' {
  const name = tidy(typed);
  if (!name) return 'missing';
  return name === current ? 'same' : { save: name };
}

export const passwordCopy = {
  title: 'Change password',
  body: 'You stay signed in here. Everywhere else is signed out.',
  current: 'Current password',
  next: 'New password',
  hint: 'At least 8 characters.',
  save: 'Save password',
  done: 'Password changed.',
  errors: {
    currentMissing: 'Enter your current password.',
  },
} as const;

/** May this person change a password? Only an account that has one. */
export function hasPassword(user: { app_metadata?: { providers?: unknown; provider?: unknown } } | null | undefined): boolean {
  const { providers, provider } = user?.app_metadata ?? {};
  return Array.isArray(providers) ? providers.includes('email') : provider === 'email';
}

/** Only when something waits to be sent: a sign-out deletes the queue. */
export const signOutCopy = {
  title: 'Sign out now?',
  body: 'Something you wrote or answered is not sent yet, and signing out deletes it. It goes out by itself once you are online.',
  confirm: 'Sign out',
  cancel: 'Stay signed in',
} as const;

export const signOutEverywhereCopy = {
  title: 'Sign out everywhere?',
  body: 'You are signed out on every phone and browser, this one too. Your account stays as it is.',
  confirm: 'Sign out everywhere',
  cancel: 'Cancel',
} as const;

export const deleteAccountCopy = {
  title: 'Delete your account?',
  body: "This happens at once and can't be undone.",
  goesTitle: 'What goes',
  goes: [
    'Your sign-in, name, picture, sentence and tags',
    'Your connections and your lines about them',
    'Your asks, answers and notes',
    'Every message you sent, and your direct chats for both of you',
  ],
  staysTitle: 'What stays',
  stays: ['Messages other people wrote in group chats', `Any report, without names, for ${reportCopyDays} days`],
  confirm: 'Delete account',
  cancel: 'Keep my account',
} as const;

// ── A suspended account ────────────────────────────────────────────────────────────────────

const helpEmail: string = owner.helpEmail;
export const suspendedCopy = {
  title: 'Your account is suspended',
  body: 'The meshfolk team did this because of the community rules. While it lasts you cannot use the app.',
  // The address only once there is one (legal/owner.ts).
  next: `${isFilledIn(helpEmail) ? `If you think we got it wrong, write to ${helpEmail}. ` : ''}You can still sign out or delete your account.`,
  contact: 'Write to us',
} as const;
