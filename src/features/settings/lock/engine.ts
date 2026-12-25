// The phone's own lock on iOS and Android, through expo-local-authentication. null in a build
// without the module and in Expo Go, whose app has no permission text for Face ID: App lock then
// does not exist in Settings. The module is loaded on first use (importing it fails without it).
import type * as LocalAuthenticationModule from 'expo-local-authentication';
import { requireOptionalNativeModule } from 'expo';

import { isExpoGo } from '@/lib/platform';

import type { LockEngine } from './types';

/**
 * Android stops drawing the app before it tells JavaScript that it left, so our cover comes too late
 * for the switcher's picture. Marking the window is in time: modules/hide-screen, our own native
 * module, in Android builds only (null on iOS and in Expo Go).
 */
const hideScreen = requireOptionalNativeModule<{ setHidden: (hidden: boolean) => Promise<void> }>('HideScreen');

function createEngine(): LockEngine {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const module = require('expo-local-authentication') as typeof LocalAuthenticationModule;
  const { AuthenticationType, SecurityLevel } = module;
  return {
    async method() {
      const level = await module.getEnrolledLevelAsync();
      if (level === SecurityLevel.NONE) return null;
      if (level === SecurityLevel.SECRET) return 'code';
      const types = await module.supportedAuthenticationTypesAsync();
      if (types.includes(AuthenticationType.FACIAL_RECOGNITION)) return 'face';
      return types.includes(AuthenticationType.FINGERPRINT) ? 'finger' : 'code';
    },
    async unlock(reason) {
      const result = await module.authenticateAsync({ promptMessage: reason, cancelLabel: 'Cancel' });
      return result.success;
    },
    hideScreen: hideScreen && ((hidden) => hideScreen.setHidden(hidden)),
  };
}

export const lockEngine: LockEngine | null =
  !isExpoGo && requireOptionalNativeModule('ExpoLocalAuthentication') ? createEngine() : null;
