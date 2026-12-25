// A phone for the browser script tests/e2e/settings.mjs: what the web does not have (notifications,
// a screen lock), driven from the page. Development builds only, and only when the page has set
// `window.__meshfolkDevice` before the app loads; else both are null, as on the real web.
//
//   window.__meshfolkDevice = {
//     push: { permission: 'ask', answer: 'granted', token: 'ExponentPushToken[...]' },
//     lock: { method: 'face', opens: true },
//   }
// While the app runs, the script reads and changes the same object: `push.forgotten` counts,
// `push.cleared` counts, `push.tap(data)` taps a notification, `push.arrives(data)` says whether
// its banner would show, `lock.hidden` whether Android would keep the app out of its switcher.
import type { PushEngine, PushPermission } from '@/features/push/types';
import type { LockEngine, LockMethod } from '@/features/settings/lock/types';

type StubPush = {
  permission: PushPermission;
  /** What the person answers to the system question. */
  answer: PushPermission;
  token: string;
  /** Tapped before the app started. */
  launch?: unknown;
  forgotten?: number;
  settingsOpened?: number;
  tap?: (data: unknown) => void;
  arrives?: (data: unknown) => boolean;
};
type StubLock = { method: LockMethod | null; opens: boolean; asked?: number; hidden?: boolean };
type Device = { push?: StubPush; lock?: StubLock };

const device = (): Device | null =>
  typeof window === 'undefined' ? null : ((window as unknown as { __meshfolkDevice?: Device }).__meshfolkDevice ?? null);

export function stubPushEngine(): PushEngine | null {
  const push = device()?.push;
  if (!push) return null;
  return {
    platform: 'ios',
    permission: async () => push.permission,
    async request() {
      if (push.permission === 'ask') push.permission = push.answer;
      return push.permission;
    },
    token: async () => push.token,
    async forget() {
      push.forgotten = (push.forgotten ?? 0) + 1;
    },
    onNewToken: () => () => undefined,
    onTap(listener) {
      push.tap = listener;
      if (push.launch !== undefined) listener(push.launch);
      delete push.launch;
      return () => {
        delete push.tap;
      };
    },
    showWhileOpen(decide) {
      push.arrives = decide;
    },
    clear: async () => undefined,
    openSettings() {
      push.settingsOpened = (push.settingsOpened ?? 0) + 1;
    },
  };
}

export function stubLockEngine(): LockEngine | null {
  const lock = device()?.lock;
  if (!lock) return null;
  return {
    method: async () => lock.method,
    async unlock() {
      lock.asked = (lock.asked ?? 0) + 1;
      return lock.opens;
    },
    async hideScreen(hidden) {
      lock.hidden = hidden;
    },
  };
}
