// Does the line carry anything? A phone on a train, in a lift or in a full room has a network and
// gets no answer, and neither the browser nor the system says so for a minute or more. Then every
// message would use up its tries and wait for a tap that nobody knows they must make.
//
// So a call without an answer is a reason to ask our server one short question. No answer to that
// either: the app counts as offline (src/lib/query.ts), what waits to be sent waits, and the
// question is asked every few seconds until something answers. A call that was only slow, or that
// its caller gave up, changes nothing.

/** The question's own time. A line that needs longer than this for one word carries nothing. */
const ANSWER_MS = 8_000;
const AGAIN_MS = 5_000;

export type LineWatch = {
  /** Put around the network: hears which calls got an answer and which none. */
  over: (network: typeof fetch) => typeof fetch;
  /** Only changes are told. The line counts as good until a call says otherwise. */
  watch: (listener: (good: boolean) => void) => () => void;
  /** Another network, or the app in front again: do not wait for the timer. */
  wake: () => void;
};

export function createLineWatch(options: {
  /** One small question to our server. Any answer resolves, also a refusal; none rejects. */
  ask: (signal: AbortSignal) => Promise<unknown>;
  /** Nobody looks: nothing is asked until wake(). */
  resting: () => boolean;
}): LineWatch {
  let good = true;
  /** The question on its way. */
  let asking: AbortController | null = null;
  /** Answers heard so far: one that came while a question was on its way counts for more than its silence. */
  let heard = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<(good: boolean) => void>();

  function tell(next: boolean) {
    if (timer) clearTimeout(timer);
    timer = next ? null : setTimeout(question, AGAIN_MS);
    if (good === next) return;
    good = next;
    listeners.forEach((listener) => listener(next));
  }

  function question() {
    if (asking || (!good && options.resting())) return;
    const before = heard;
    const stop = new AbortController();
    asking = stop;
    const late = setTimeout(() => stop.abort(), ANSWER_MS);
    options
      .ask(stop.signal)
      .then(() => true, () => false)
      .then((answered) => {
        clearTimeout(late);
        if (asking !== stop) return; // Asked anew meanwhile, on another network.
        asking = null;
        tell(answered || heard > before);
      });
  }

  return {
    over: (network) => async (input, init) => {
      try {
        const answer = await network(input, init);
        heard += 1;
        if (!good) tell(true);
        return answer;
      } catch (error) {
        if (good && !init?.signal?.aborted) question();
        throw error;
      }
    },
    watch(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    wake() {
      if (good) return;
      // A question may still hang on the network that is gone.
      asking?.abort();
      asking = null;
      question();
    },
  };
}
