import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { withTimeLimit } from './timeLimit';

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** A network that never answers, and notices when it is told to stop. */
function silence() {
  const seen: AbortSignal[] = [];
  const network = vi.fn((_: unknown, init?: RequestInit) => {
    seen.push(init!.signal!);
    return new Promise<Response>((_resolve, reject) => {
      init!.signal!.addEventListener('abort', () => reject(new Error('aborted')));
    });
  });
  return { network: network as unknown as typeof fetch, seen };
}

describe('withTimeLimit', () => {
  it('gives up after 20 seconds, and stops the request', async () => {
    const { network, seen } = silence();
    const call = withTimeLimit(network)('https://x.test');
    const failed = vi.fn();
    call.catch(failed);
    await vi.advanceTimersByTimeAsync(19_900);
    expect(failed).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(failed.mock.calls[0]?.[0]).toMatchObject({ name: 'AbortError' });
    expect(seen[0]?.aborted).toBe(true);
  });

  it("stops when the caller stops, before or during the request", async () => {
    const { network, seen } = silence();
    const caller = new AbortController();
    const call = withTimeLimit(network)('https://x.test', { signal: caller.signal }).catch((e: Error) => e.message);
    caller.abort();
    expect(await call).toBe('aborted');
    void withTimeLimit(network)('https://x.test', { signal: caller.signal }).catch(() => undefined);
    expect(seen.map((signal) => signal.aborted)).toEqual([true, true]);
  });

  it('gives an answer that stops half way 40 seconds more', async () => {
    let signal: AbortSignal | undefined;
    const network = (async (_: unknown, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return new Response('{}');
    }) as typeof fetch;
    const answer = await withTimeLimit(network)('https://x.test', { method: 'POST' });
    expect(await answer.text()).toBe('{}');
    await vi.advanceTimersByTimeAsync(39_000);
    expect(signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(signal?.aborted).toBe(true);
  });
});
