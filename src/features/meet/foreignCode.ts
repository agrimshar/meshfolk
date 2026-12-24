// The camera sees a code that is not one of ours: a poster, a ticket, another app. Said only when it
// stays in the picture, because a code on a wall passes through while the phone moves to theirs, and
// taken back when it is gone. No React and no camera here: foreignCode.test.ts plays both.

/** It has been in the picture this long. */
export const FOREIGN_AFTER_MS = 1_500;
/** Not reported for this long: gone. A camera misses a picture now and then. */
export const FOREIGN_GONE_MS = 700;

export function createForeignWatch(changed: (inView: boolean) => void) {
  let since: number | null = null;
  let said = false;
  let gone: ReturnType<typeof setTimeout> | undefined;

  function clear() {
    clearTimeout(gone);
    since = null;
    if (!said) return;
    said = false;
    changed(false);
  }

  return {
    /** Such a code was read. Called many times a second while it is in the picture. */
    saw(now: number) {
      since ??= now;
      clearTimeout(gone);
      gone = setTimeout(clear, FOREIGN_GONE_MS);
      if (said || now - since < FOREIGN_AFTER_MS) return;
      said = true;
      changed(true);
    },
    /** One of ours was read, or the camera is not in front any more. */
    clear,
  };
}
