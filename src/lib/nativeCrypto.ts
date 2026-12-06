// iOS and Android: the two WebCrypto members Supabase Auth needs for PKCE, from expo-crypto.
//
// Hermes has no `crypto`. Without these, supabase-js makes its PKCE code verifier with
// Math.random and sends it as a plain challenge ("WebCrypto API is not supported. Code
// challenge method will default to use plain instead of sha256."). With them: random bytes
// from the platform and an S256 challenge. Imported first by supabase.ts, so it is in place
// before the client exists. Web has WebCrypto already and is left alone; a member that is
// already there is never replaced.
import { CryptoDigestAlgorithm, digest, getRandomValues } from 'expo-crypto';
import { Platform } from 'react-native';

type CryptoLike = {
  getRandomValues?: (array: Uint8Array | Uint32Array) => unknown;
  subtle?: { digest?: (algorithm: unknown, data: BufferSource) => Promise<ArrayBuffer> };
};

/** The name of a SHA-256 request, as WebCrypto spells it ('SHA-256' or { name: 'SHA-256' }). */
function isSha256(algorithm: unknown): boolean {
  const name = typeof algorithm === 'string' ? algorithm : (algorithm as { name?: unknown } | null)?.name;
  return typeof name === 'string' && name.toUpperCase() === 'SHA-256';
}

if (Platform.OS !== 'web') {
  const g = globalThis as unknown as { crypto?: CryptoLike };
  const c: CryptoLike = g.crypto ?? {};
  if (typeof c.getRandomValues !== 'function') {
    c.getRandomValues = (array) => getRandomValues(array);
  }
  if (typeof c.subtle?.digest !== 'function') {
    c.subtle = {
      ...c.subtle,
      digest: (algorithm, data) =>
        isSha256(algorithm)
          ? digest(CryptoDigestAlgorithm.SHA256, data)
          : Promise.reject(new Error('Only SHA-256 is available.')),
    };
  }
  if (!g.crypto) g.crypto = c;
}
