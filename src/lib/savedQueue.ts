// The offline queue as it is kept on the device: answers and messages that wait, are on their
// way or could not be sent. Pure rules; src/lib/queueStore.ts applies them.
//
// Kept under its own key, apart from the query cache, because nothing a person wrote may go
// with a cached copy: no maximum age, not dropped when a cached shape changes. The text is
//   { v: 1, owner, items: [{ id, action, variables, at, state, code?, tried?, scope? }] }
// - `owner`: whose it is. Read only for that person; anyone else's is deleted unread.
// - `v`: raise it when an item's meaning changes, and turn older items into the new shape in
//   readQueue. Items this build does not know (written by a newer one, or by another tab) are
//   carried along untouched (mergeQueue).
// - An item older than its limit is not sent by surprise: it comes back as failed with the
//   code too_old, so the person sees it and decides.

export const QUEUE_VERSION = 1;

/** How long an action may wait and still be sent by itself: an ask lives 7 days too. */
export const WAIT_DAYS = 7;
const DAY = 24 * 60 * 60 * 1000;

export type QueueItem = {
  /** Which thing this is about: one item per message, per answer to one request, or per line about one person. */
  id: string;
  /** The second part of its mutation key: 'send_message'. */
  action: string;
  variables: Record<string, unknown>;
  /** When the person did it (ms). */
  at: number;
  /** 'waiting': send it. 'failed': show it as not sent. */
  state: 'waiting' | 'failed';
  /** failed: why (an ApiErrorCode). */
  code?: string;
  /** waiting: an earlier try may have reached the server. */
  tried?: true;
  /** Items with one scope are sent one after another. */
  scope?: string;
};

export type SavedQueue = { owner: string; items: QueueItem[] };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';

/** The message, the request or the person an action is about, if it names one. */
export function subjectOf(variables: unknown): string | null {
  if (!isObject(variables)) return null;
  if (isText(variables.client_id)) return variables.client_id;
  if (isText(variables.contact_id)) return variables.contact_id;
  return isText(variables.request_id) ? variables.request_id : null;
}

export function itemId(action: string, variables: unknown, at: number): string {
  return `${action}:${subjectOf(variables) ?? at}`;
}

/** What a screen reads without looking twice, so a damaged item must not come back. */
const TEXT_FIELDS: Record<string, readonly string[]> = {
  send_message: ['conversation_id', 'body', 'client_id', 'sent_at'],
  submit_vouch: ['request_id'],
  pass_on_request: ['request_id'],
  help_directly: ['request_id'],
  respond_to_intro: ['request_id'],
  set_note: ['contact_id'],
  answer_introduction: ['request_id'],
};

function isItem(v: unknown): v is QueueItem {
  return (
    isObject(v) &&
    isText(v.id) &&
    isText(v.action) &&
    isObject(v.variables) &&
    typeof v.at === 'number' &&
    (v.state === 'waiting' || v.state === 'failed') &&
    (TEXT_FIELDS[v.action] ?? []).every((field) => isText((v.variables as Record<string, unknown>)[field]))
  );
}

/** Read a saved queue. `damaged`: how many items could not be read (they are left out). */
export function readQueue(raw: string | null | undefined): (SavedQueue & { damaged: number }) | null {
  if (!raw) return null;
  let saved: unknown;
  try {
    saved = JSON.parse(raw);
  } catch {
    return { owner: '', items: [], damaged: 1 };
  }
  if (!isObject(saved) || !isText(saved.owner)) return { owner: '', items: [], damaged: 1 };
  const all: unknown[] = Array.isArray(saved.items) ? saved.items : [];
  const items = all.filter(isItem);
  return { owner: saved.owner, items, damaged: all.length - items.length };
}

/** The text to keep, or null when there is nothing left to keep. */
export function writeQueue(owner: string, items: readonly QueueItem[]): string | null {
  return items.length > 0 ? JSON.stringify({ v: QUEUE_VERSION, owner, items }) : null;
}

/**
 * What to write over `saved`: my items, and the saved ones this run has never held (`known`):
 * another tab's, and those of a newer build.
 */
export function mergeQueue(
  saved: SavedQueue | null,
  mine: readonly QueueItem[],
  owner: string,
  known: ReadonlySet<string>,
): QueueItem[] {
  const others = saved?.owner === owner ? saved.items.filter((item) => !known.has(item.id)) : [];
  return byTime([...others, ...mine]);
}

/** One item per id (the later one in the list wins), oldest first. */
export function byTime(items: readonly QueueItem[]): QueueItem[] {
  return [...new Map(items.map((item) => [item.id, item])).values()].sort((a, b) => a.at - b.at);
}

export function isTooOld(at: number, now: number, waitDays: number = WAIT_DAYS): boolean {
  return now - at > waitDays * DAY;
}

/** An item as it comes back: one that waited too long comes back as failed. */
export function reviveItem(item: QueueItem, now: number, waitDays?: number): QueueItem {
  if (item.state !== 'waiting' || !isTooOld(item.at, now, waitDays)) return item;
  return { ...item, state: 'failed', code: 'too_old' };
}

/**
 * Items from the mutations that builds up to 1.1.0 kept inside the query cache, so an update
 * loses nothing. They hold { mutationKey: ['offline', action], state, scope }.
 */
export function itemsFromOldCache(mutations: unknown): QueueItem[] {
  if (!Array.isArray(mutations)) return [];
  return mutations.flatMap((m: unknown) => {
    if (!isObject(m) || !isObject(m.state) || !Array.isArray(m.mutationKey) || m.mutationKey[0] !== 'offline') return [];
    const [, action] = m.mutationKey as unknown[];
    const { variables, submittedAt, status, error } = m.state;
    if (!isText(action) || typeof submittedAt !== 'number') return [];
    const failed = status === 'error';
    const item = {
      id: itemId(action, variables, submittedAt),
      action,
      variables,
      at: submittedAt,
      state: failed ? 'failed' : 'waiting',
      ...(failed ? { code: isObject(error) && isText(error.code) ? error.code : 'network' } : null),
      ...(isObject(m.scope) && isText(m.scope.id) ? { scope: m.scope.id } : null),
    };
    return isItem(item) ? [item] : [];
  });
}
