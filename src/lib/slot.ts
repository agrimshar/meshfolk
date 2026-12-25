// One value in the device's storage, written strictly in order: a remove asked for after a
// write always lands after it, so signing out cannot be overtaken by an earlier save. The text
// is made at the moment of writing, so the caller can still look whose data it is.

export type TextStorage = {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
  removeItem: (key: string) => Promise<void>;
};

export type Slot = {
  /** Tries twice: a read can fail once right after a start (Android) and then work. */
  read: () => Promise<string | null>;
  /** `make` runs when it is this write's turn. undefined: write nothing. null: remove the value. */
  write: (make: () => string | null | undefined) => Promise<void>;
  /** As write, with the stored text at hand (another browser tab may have changed it); null if it cannot be read. */
  update: (make: (stored: string | null) => string | null | undefined) => Promise<void>;
  remove: () => Promise<void>;
};

/** `storage` null (the web app's pages rendered on a server): reads nothing, keeps nothing. */
export function createSlot(storage: TextStorage | null, key: string): Slot {
  let last: Promise<unknown> = Promise.resolve();
  const inOrder = <T>(work: () => Promise<T>): Promise<T> => {
    const run = last.then(work);
    last = run.catch(() => undefined);
    return run;
  };
  const put = async (text: string | null | undefined) => {
    if (text === undefined) return;
    if (text === null) await storage?.removeItem(key);
    else await storage?.setItem(key, text);
  };
  return {
    read: () => inOrder(async () => (await storage?.getItem(key).catch(() => storage.getItem(key))) ?? null),
    write: (make) => inOrder(() => put(make())),
    update: (make) => inOrder(async () => put(make((await storage?.getItem(key).catch(() => null)) ?? null))),
    remove: () => inOrder(() => put(null)),
  };
}
