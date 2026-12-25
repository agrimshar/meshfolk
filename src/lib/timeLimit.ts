// fetch with a time limit. No platform has one of its own (on Android a request can wait for ever,
// after a change from Wi-Fi to mobile for one), and one call without an answer holds up everything
// that waits its turn behind it.
//
// 20 seconds until the answer starts, then 40 for the rest of it. The caller's own signal counts
// too. What ran out is thrown as an AbortError: supabase-js does not try that again by itself, and
// it reaches the app as "no connection" (toApiError in api/context.ts).

export const ANSWER_MS = 20_000;
const REST_MS = 40_000;

/** Not a failure of the app: there is no usable connection now. */
export function noConnection(why: string): Error {
  return Object.assign(new Error(why), { name: 'AbortError' });
}

export function withTimeLimit(network: typeof fetch): typeof fetch {
  return async (input, init) => {
    const stop = new AbortController();
    const caller = init?.signal;
    if (caller?.aborted) stop.abort();
    else caller?.addEventListener('abort', () => stop.abort(), { once: true });

    let timer: ReturnType<typeof setTimeout> | undefined;
    const tooLate = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        reject(noConnection('No answer in time'));
        stop.abort();
      }, ANSWER_MS);
    });
    try {
      const answer = await Promise.race([network(input, { ...init, signal: stop.signal }), tooLate]);
      // An answer that is already read does not notice.
      setTimeout(() => stop.abort(), REST_MS);
      return answer;
    } finally {
      clearTimeout(timer);
    }
  };
}
