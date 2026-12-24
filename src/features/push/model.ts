// Notifications on the phone: the words of our own question, and what a push does here. Pure.
import { isSignedInPath, routes } from '@/lib/routes';

/** Our card, before the system asks. Once per phone, after the first connection or the first ask. */
export const askCopy = {
  title: 'Hear when you are needed',
  body: 'We tell you when someone asks for an introduction, says yes or writes to you. A lock screen never shows a name or a message.',
  yes: 'Turn on notifications',
  no: 'Not now',
} as const;

/** The rows in Settings while this phone may not be told. */
export const permissionCopy = {
  ask: { label: 'Turn on notifications', sub: 'Hear when you are needed' },
  blocked: { label: 'Notifications are off', sub: "Turn them on in your phone's settings" },
} as const;

/**
 * Can a push reach this Android build? Only with the Firebase file inside (app.config.js). `builtWith`
 * is the app config packed with the build, a text on Android: the config of an update that came later
 * says how the update was made, not what the phone holds.
 */
export function hasFirebase(builtWith: unknown): boolean {
  try {
    const config = (typeof builtWith === 'string' ? JSON.parse(builtWith) : builtWith) as { android?: { googleServicesFile?: unknown } } | null;
    return Boolean(config?.android?.googleServicesFile);
  } catch {
    return false;
  }
}

/** What the server puts in a push: `{ kind, path }`. Anything else is not ours. */
export type PushData = { kind: string; path: string };

export function pushData(data: unknown): PushData | null {
  if (!data || typeof data !== 'object') return null;
  const { kind, path } = data as { kind?: unknown; path?: unknown };
  return typeof kind === 'string' && typeof path === 'string' && isSignedInPath(path) ? { kind, path } : null;
}

/** Where a tap leads. All that comes to the Inbox by push is on its Requests side. */
export function tapTarget(data: unknown): string | null {
  const push = pushData(data);
  if (!push) return null;
  return push.path === routes.inbox ? routes.inboxRequests : push.path;
}

/** Is the screen that a push is about the one in front? `pathname` has no query. */
export function isAbout(data: unknown, pathname: string): boolean {
  return pushData(data)?.path === pathname;
}

/** Someone scanned my code, or said yes to my ask: the app shows these itself, over any screen. */
const SHOWN_BY_THE_APP = ['link_ask', 'link_yes'];

/** A push that arrives while the app is open shows its banner, but for the chat or the Inbox in front. */
export function showsWhileOpen(data: unknown, pathname: string): boolean {
  const push = pushData(data);
  if (!push) return false;
  return !SHOWN_BY_THE_APP.includes(push.kind) && !isAbout(data, pathname);
}

/** A quiet place for our question: a tab, never the camera, a chat or a form. */
export function isCalmPlace(pathname: string): boolean {
  return [routes.network, routes.people, routes.meet, routes.inbox, routes.pastRequests].some((path) => path === pathname);
}

/**
 * Which sign-in this is, read from the access token without checking it: the phone registers once
 * for each, because the server forgets its address when the session ends.
 */
export function sessionIdOf(accessToken: string | undefined): string | null {
  const body = accessToken?.split('.')[1];
  if (!body) return null;
  try {
    const { session_id: id } = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/'))) as { session_id?: unknown };
    return typeof id === 'string' ? id : null;
  } catch {
    return null;
  }
}
