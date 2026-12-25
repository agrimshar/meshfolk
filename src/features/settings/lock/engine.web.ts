// A browser has no lock of the phone to ask, so App lock hides. In development a browser script can
// put a phone in its place (src/dev/device/stubs.ts).
import type { stubLockEngine } from '@/dev/device/stubs';

import type { LockEngine } from './types';

export const lockEngine: LockEngine | null = __DEV__
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@/dev/device/stubs') as { stubLockEngine: typeof stubLockEngine }).stubLockEngine()
  : null;
