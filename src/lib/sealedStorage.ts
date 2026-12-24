// Where the session lives on a phone: the session itself in the app's plain storage, sealed with
// a random key that only the Keychain (iOS) or the Keystore (Android) holds. The session is too
// long for those, and plain storage alone can be read from a copy of the phone.
//
// Pure: the storage and the cipher are passed in (src/lib/authStorage.ts), so every rule here
// runs in unit tests.
//
// Nobody is signed out by it:
// - A session that an earlier build saved in the open is read as it is, and sealed on the way.
// - No key to be had (an old build, a phone without a Keystore), or one that seals nothing: saved
//   in the open, as before. Otherwise every start would begin at Sign in.
// - The key cannot be read just now (it happens right after a start): asked again for about two
//   seconds. Then reading throws and nothing is written or removed: the next start finds the
//   session. The cache and the queue wait for it too (src/lib/query.ts, restoreLater).
// - A new session in such a moment is kept in memory, never written in the open, and sealed as soon
//   as the key can be read (every call of the app reads the session).
// - Sealed with a key that is gone (a backup put on another phone): reads as signed out.

export type PlainStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export type Seal = {
  seal: (text: string) => Promise<string>;
  /** null: it was sealed with another key, or changed since. */
  open: (sealed: string) => Promise<string | null>;
};

/** In front of a sealed value. A session is JSON, so it never starts like this. */
const MARK = 'sealed1:';

/** The waits between the tries to read the key, in ms. */
const TRY_AGAIN_AFTER = [200, 600, 1200];

/**
 * `loadSeal` answers null when this phone has no place for a key, and throws when there is one
 * that cannot be read now. It is asked again until it has answered once.
 */
export function sealedStorage(
  plain: PlainStorage,
  loadSeal: () => Promise<Seal | null>,
  tryAgainAfter: readonly number[] = TRY_AGAIN_AFTER,
): PlainStorage {
  let loaded: Promise<Seal | null> | null = null;
  const seal = () => {
    loaded ??= loadSeal().catch((error: unknown) => {
      loaded = null;
      throw error;
    });
    return loaded;
  };

  async function patientSeal() {
    for (const wait of tryAgainAfter) {
      try {
        return await seal();
      } catch {
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
    return seal();
  }

  // One at a time: sealing an old session must never write over a newer one.
  let last: Promise<unknown> = Promise.resolve();
  function inTurn<T>(run: () => Promise<T>): Promise<T> {
    const next = last.then(run, run);
    last = next.catch(() => undefined);
    return next;
  }

  /** What waits for the key. */
  const waiting = new Map<string, string>();

  async function write(key: string, value: string, getSeal: () => Promise<Seal | null>): Promise<void> {
    waiting.set(key, value);
    let lock: Seal | null;
    try {
      lock = await getSeal();
    } catch {
      return;
    }
    const kept = lock ? await lock.seal(value).then((sealed) => MARK + sealed, () => value) : value;
    await plain.setItem(key, kept);
    waiting.delete(key);
  }

  return {
    getItem: (key) =>
      inTurn(async () => {
        const newer = waiting.get(key);
        const kept = newer ?? (await plain.getItem(key));
        if (kept === null) return null;
        if (newer !== undefined || !kept.startsWith(MARK)) {
          // Sealed on the way, if that works now.
          await write(key, kept, seal).catch(() => undefined);
          return kept;
        }
        const lock = await patientSeal();
        return lock ? lock.open(kept.slice(MARK.length)) : null;
      }),
    setItem: (key, value) => inTurn(() => write(key, value, patientSeal)),
    removeItem: (key) =>
      inTurn(() => {
        waiting.delete(key);
        return plain.removeItem(key);
      }),
  };
}
