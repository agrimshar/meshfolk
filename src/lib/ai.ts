// AI never blocks the app (handoff, AI rules 4 and 5). Every AI call goes through
// withAiCap: at most 4 seconds, and any failure (no key, timeout, offline, a bad answer)
// becomes { status: 'unavailable' }, so the caller keeps its keyword result or plain text.
import type { AiResult } from './api.types';

export const AI_CAP_MS = 4000;

export async function withAiCap<T>(call: () => Promise<AiResult<T>>, ms: number = AI_CAP_MS): Promise<AiResult<T>> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<AiResult<T>>((resolve) => {
    timer = setTimeout(() => resolve({ status: 'unavailable' }), ms);
  });
  try {
    return await Promise.race([call().catch((): AiResult<T> => ({ status: 'unavailable' })), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Keep a good AI answer for good; ask again next time after 'unavailable'. */
export function aiStaleTime(query: { state: { data?: AiResult<unknown> } }): number {
  return query.state.data?.status === 'ok' ? Infinity : 0;
}

/** The text of an AI answer, or null when there is none to show. */
export function aiText(result: AiResult<string> | undefined): string | null {
  return result?.status === 'ok' && result.data.trim() ? result.data.trim() : null;
}
