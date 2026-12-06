// Client-made ids. A message's client_id makes a retried send land once (api.sendMessage).
import * as Crypto from 'expo-crypto';

/** A v4 uuid (expo-crypto on native, crypto.randomUUID on web). */
export function newClientId(): string {
  return Crypto.randomUUID();
}
