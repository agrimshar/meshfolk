// The session's storage on iOS and Android (src/lib/supabase.ts): AsyncStorage, sealed with
// AES-GCM (expo-crypto) under a random 256-bit key that expo-secure-store keeps in the Keychain or
// the Keystore. The rules are in sealedStorage.ts. The web keeps the session in localStorage
// (authStorage.web.ts).
//
// The key stays on this phone: it is in no backup and moves to no other phone. It can be read
// from the first unlock after a restart on, so a start in the background finds the session.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { requireOptionalNativeModule } from 'expo';
import { AESEncryptionKey, aesDecryptAsync, aesEncryptAsync, AESSealedData } from 'expo-crypto';
import type * as SecureStoreModule from 'expo-secure-store';

import { sealedStorage, type Seal } from './sealedStorage';

const KEY_NAME = 'meshfolk.session-key';

async function loadSeal(): Promise<Seal | null> {
  // An older build of the app has no such module, and its JavaScript throws when it loads there.
  if (!requireOptionalNativeModule('ExpoSecureStore')) return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const SecureStore = require('expo-secure-store') as typeof SecureStoreModule;
  if (!(await SecureStore.isAvailableAsync())) return null;

  const options = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY };
  const kept = await SecureStore.getItemAsync(KEY_NAME, options);
  const key = kept ? await AESEncryptionKey.import(kept, 'base64') : await AESEncryptionKey.generate();
  if (!kept) await SecureStore.setItemAsync(KEY_NAME, await key.encoded('base64'), options);
  return sealBy(key);
}

/** One text, one string: base64 of the nonce, the sealed text and its tag. */
export function sealBy(key: AESEncryptionKey): Seal {
  return {
    async seal(text) {
      const sealed = await aesEncryptAsync(new TextEncoder().encode(text), key);
      return sealed.combined('base64');
    },
    async open(value) {
      try {
        return new TextDecoder().decode(await aesDecryptAsync(AESSealedData.fromCombined(value), key));
      } catch {
        return null;
      }
    },
  };
}

export const authStorage = sealedStorage(AsyncStorage, loadSeal);
