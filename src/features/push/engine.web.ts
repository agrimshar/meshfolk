// The web has no pushes, so everything about them hides. In development a browser script can put a
// phone in its place (src/dev/device/stubs.ts) to walk through the screens.
import type { stubPushEngine } from '@/dev/device/stubs';

import type { PushEngine } from './types';

export const pushEngine: PushEngine | null = __DEV__
  ? // eslint-disable-next-line @typescript-eslint/no-require-imports
    (require('@/dev/device/stubs') as { stubPushEngine: typeof stubPushEngine }).stubPushEngine()
  : null;
