// The search bar on Network and its results.
//
// First my own people, found on this phone as I type (names, tags, my lines). Then two answers from
// the server, each asked for once typing rests: the words themselves after 400 ms (two letters after
// 700, one never; longer for someone who types slowly, restBeforeSearch), and after 700 ms AI, for someone who said yes to it, names tags that fit the ask;
// if any is new, a second search adds its people without moving a row that is on screen. Return, or
// an example, searches at once. A search that nobody waits for any more is dropped on its way, and
// none is kept on the device (src/lib/contract/cached.ts).
import { useQuery } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';

import { useToast } from '@/components';
import { useSession } from '@/features/auth/session';
import { useOpenDirectChat } from '@/features/chat/open';
import { askPreview, newestFirst } from '@/features/inbox/model';
import { useInboxQuery, usePastQuery } from '@/features/inbox/queries';
import { askSomeone } from '@/features/inbox/useSomeone';
import { useMyLines } from '@/features/memory/hooks';
import { aiStaleTime, withAiCap } from '@/lib/ai';
import type { InboxRequest } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorCode, errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { useDebounced } from '@/lib/useDebounced';

import { askState, someoneToAsk } from './askModel';
import { keptWith, untilLine } from './keptModel';
import {
  askInput,
  canSearch,
  exampleAsks,
  isEcho,
  isSameAsk,
  isSearch,
  mergeSearch,
  networkCopy,
  restBeforeSearch,
  searchSpoken,
  searchVM,
  tagsToAdd,
  typingGap,
  type ThroughRowVM,
} from './model';
import { findMine, type PersonRowVM } from './people';
import { useKeptAsksQuery, useKnown, useNetworkQuery } from './queries';
import { useAskStatus } from './useAsk';
import { useKeep } from './useKeep';

const SEARCH_AFTER_MS = 400;
/** For two letters, which may be the start of a word, and for AI. */
const SLOW_MS = 700;
/** Typed again within this, a text shows its old results while the new ones load. */
const REMEMBER_MS = 5 * 60 * 1000;

export type NetworkSearchModel = {
  text: string;
  setText: (value: string) => void;
  clear: () => void;
  /** Return on the keyboard: search now. */
  submit: () => void;
  /** Results replace the bloom. */
  active: boolean;
  /** The bar is open (fixes handoff F8): from focus until close(). */
  expanded: boolean;
  /** The field got focus: open the bar. */
  open: () => void;
  /** Cancel, the scrim, Escape, Android back: clear the text and close the bar. */
  close: () => void;
  /** Open with nothing to search yet: the scrim and the panel with the example asks. */
  showExamples: boolean;
  /** The line over the examples, and whether it is about AI (I said yes to it). */
  about: { line: string; ai: boolean };
  /** Asks that find somebody first (exampleAsks). They stay the same while the bar is open. */
  examples: readonly string[];
  /** An example chip: its words become the ask. */
  fillExample: (text: string) => void;
  /** To the asks I keep; null while there are none. */
  openKept: (() => void) | null;
  /** offline: nothing to show, and the search goes on by itself when the phone is back. */
  status: 'idle' | 'searching' | 'ready' | 'error' | 'offline';
  /** The matched tags (TagChip, tone "match"). */
  chips: { tag: string; label: string }[];
  /** AI may still add tags: the chips show the quiet refining state, the results stay tappable. */
  refining: boolean;
  /** "Sam may know someone who can help", and "Ask Sam", which opens the Ask popup with askTarget. */
  through: ThroughRowVM[];
  /** The first of them whom I can ask right now has the one filled button; null when I can ask nobody. */
  filled: string | null;
  /** My own people who fit, with "Message": message(row.id). Name or avatar: openPerson(row.href). */
  direct: PersonRowVM[];
  /** The server's answer is on its way, or did not come: a line under my own people. */
  rest: { state: 'loading' } | { state: 'offline' | 'error'; line: string } | null;
  noResults: NoMatchModel | null;
  /** I searched so much that the server rests, and nobody I know fits: no "Try again", which could not help. */
  resting: { title: string; body: string } | null;
  /** What was found, for a screen reader, once it is complete. */
  spoken: string | null;
  error: string | null;
  /** Message pill on a direct row: opens the chat (2 taps from the search bar). */
  message: (contactId: string) => void;
  /** The contact whose chat is opening (spinner on that Message pill), or null. */
  messagePendingId: string | null;
  /** The line when opening a chat from a Message pill failed, or null. Cleared on the next try or a text change. */
  messageError: string | null;
  openPerson: (href: string) => void;
  /** Run the failed search again. Null when that cannot help: I searched too much for now. */
  retry: (() => void) | null;
  copy: typeof networkCopy;
};

/** Nobody matches: two ways on. */
export type NoMatchModel = {
  title: string;
  body: string;
  /** "Ask someone anyway", with the words kept. Null while there is nobody I may ask right now. */
  askAnyone: (() => void) | null;
  /** "Keep looking". Null once these words are kept. */
  keep: (() => void) | null;
  openKept: () => void;
};

const NO_TAGS: readonly string[] = [];
const NOBODY: never[] = [];
const OFFLINE_LINE = "You're offline. Who they know shows once you're back online.";

export function useNetworkSearch(): NetworkSearchModel {
  const { status: session, profile } = useSession();
  const ready = session === 'ready';
  const [text, setTextState] = useState('');
  const [expanded, setExpanded] = useState(false);
  /** The words that Return or an example sent; nothing once the text is another. */
  const [sent, setSent] = useState('');
  const [gap, setGap] = useState(0);
  const changedAt = useRef(0);
  const trimmed = tidy(text);
  const now = sent === trimmed && canSearch(trimmed);
  const quick = useDebounced(trimmed, restBeforeSearch(gap, SEARCH_AFTER_MS));
  const slow = useDebounced(trimmed, restBeforeSearch(gap, SLOW_MS));
  const searched = now ? trimmed : isSearch(quick) ? quick : canSearch(slow) ? slow : '';
  const aiText = now ? trimmed : slow;
  const chat = useOpenDirectChat();
  const network = useNetworkQuery();
  const contacts = useMyLines(network.data ?? NOBODY);
  const known = useKnown(contacts, trimmed);
  const limits = useAskStatus();
  const kept = useKeptAsksQuery();
  const { keep } = useKeep();
  const toast = useToast();
  const inbox = useInboxQuery();
  const past = usePastQuery(expanded);
  const [examples, setExamples] = useState<readonly string[]>(networkCopy.examples);

  // Never fresh: an accepted introduction or a block changes the results with no event here.
  const keyword = useQuery({
    queryKey: queryKeys.search(searched, []),
    queryFn: ({ signal }) => api.searchNetwork({ text: searched }, { signal }),
    enabled: ready && searched !== '',
    placeholderData: (results, query) => (isSameAsk(String(query?.queryKey[1]), searched) ? results : undefined),
    staleTime: 0,
    gcTime: REMEMBER_MS,
  });

  // The answer is remembered as the AI gave it: a good one stays, 'unavailable' (a timeout, a
  // cold start, the hourly limit) only until this ask is typed again.
  const wantsAi = ready && profile?.ai_enabled === true;
  // Somebody's name is no ask: the AI does not get it.
  const isName = contacts.some((c) => c.first_name.toLowerCase() === aiText.toLowerCase());
  const aiTags = useQuery({
    queryKey: queryKeys.searchAiTags(aiText),
    queryFn: ({ signal }) => withAiCap(() => api.ai.tagsFromAsk(aiText, { signal })),
    enabled: wantsAi && !isName && (now || isSearch(aiText)),
    staleTime: aiStaleTime,
    gcTime: REMEMBER_MS,
    retry: false,
  });
  const found = keyword.isPlaceholderData ? undefined : keyword.data;
  const aiAnswer = aiText === searched && aiTags.data?.status === 'ok' ? aiTags.data.data : NO_TAGS;
  const newTags = found || keyword.isError ? tagsToAdd(aiAnswer, found?.tags ?? NO_TAGS) : NO_TAGS;
  const refined = useQuery({
    queryKey: queryKeys.search(aiText, newTags),
    queryFn: ({ signal }) => api.searchNetwork({ text: aiText, tags: [...newTags] }, { signal }),
    enabled: ready && newTags.length > 0,
    staleTime: 0,
    gcTime: REMEMBER_MS,
  });

  // Two letters: once they were searched, or are what is left of a search.
  const active = now || isSearch(trimmed) || (canSearch(trimmed) && isSameAsk(slow, trimmed) && canSearch(slow));
  // Offline a search waits for the network. What an earlier text found is no answer to this one.
  const offline = keyword.fetchStatus === 'paused';
  const sameAsk = isSameAsk(searched, trimmed);
  const results = sameAsk && !(offline && keyword.isPlaceholderData) ? keyword.data : undefined;
  const added = sameAsk && newTags.length > 0 ? refined.data : undefined;
  const merged = useMemo(() => mergeSearch(results, added), [results, added]);
  const direct = useMemo(() => (active ? findMine(known, trimmed, merged?.direct) : NOBODY), [active, known, trimmed, merged]);
  const view = useMemo(() => searchVM(merged, trimmed), [merged, trimmed]);

  const refining = active && wantsAi && (trimmed !== aiText || aiTags.isFetching || (newTags.length > 0 && refined.isFetching));
  const failed = keyword.isError && searched === trimmed;
  const tooMany = failed && errorCode(keyword.error) === 'rate_limited';
  let server: NetworkSearchModel['status'] = 'searching';
  if (merged) server = 'ready';
  else if (offline) server = 'offline';
  else if (failed) server = 'error';
  let status: NetworkSearchModel['status'] = 'idle';
  if (active) status = direct.length > 0 ? 'ready' : server;
  const error = failed ? errorText(keyword.error, 'search') : null;
  let rest: NetworkSearchModel['rest'] = null;
  if (status === 'ready' && server === 'searching') rest = { state: 'loading' };
  else if (status === 'ready' && server === 'offline') rest = { state: 'offline', line: OFFLINE_LINE };
  else if (status === 'ready' && server === 'error') rest = { state: 'error', line: error ?? '' };

  const empty = status === 'ready' && view.through.length === 0 && direct.length === 0;
  const settled = searched === trimmed && !keyword.isFetching && !refining;
  const words = { message: trimmed, tags: [...(merged?.tags ?? [])] };
  const already = keptWith(kept.data, trimmed);
  const openKept = () => nav.push(routes.asks);
  const { noMatch } = networkCopy;
  const keptLine = already ? noMatch.keptUntil(untilLine(already.closes_at, new Date())) : null;

  const change = (value: string) => {
    chat.clearError();
    const at = Date.now();
    setGap(typingGap(gap, at - changedAt.current));
    changedAt.current = at;
    setTextState(askInput(value));
    setSent('');
  };

  return {
    text,
    setText: change,
    clear: () => change(''),
    submit: () => setSent(trimmed),
    active,
    expanded,
    open: () => {
      if (!expanded) setExamples(exampleAsks(myAsks([...(inbox.data ?? []), ...(past.data ?? [])]), contacts));
      setExpanded(true);
    },
    close: () => {
      change('');
      setExpanded(false);
    },
    showExamples: expanded && !active,
    about: { line: wantsAi ? networkCopy.aiLine : networkCopy.plainLine, ai: wantsAi },
    examples,
    openKept: (kept.data?.length ?? 0) > 0 ? openKept : null,
    fillExample: (example) => {
      change(example);
      setSent(tidy(example));
      setExpanded(true);
    },
    status,
    // With AI there may be more to come after the first one.
    chips: !wantsAi && isEcho(view.chips, trimmed) ? [] : view.chips,
    refining,
    through: view.through,
    filled: view.through.find((row) => askState(limits.status, row.key, limits.now).kind === 'ask')?.key ?? null,
    direct,
    rest,
    noResults:
      empty && settled
        ? {
            title: noMatch.title,
            body: keptLine ?? noMatch.body,
            askAnyone: someoneToAsk(contacts, limits.status, limits.now) ? () => askSomeone(words) : null,
            keep: already ? null : () => keep(words, { onError: (line) => toast.show(line, { problem: true }) }),
            openKept,
          }
        : null,
    resting: status === 'error' && tooMany ? networkCopy.resting : null,
    spoken: status !== 'ready' || !settled ? null : empty && keptLine ? keptLine : searchSpoken({ through: view.through, direct }),
    error: status === 'error' ? error : null,
    message: (contactId) => chat.open(contactId),
    messagePendingId: chat.pendingId,
    messageError: chat.error,
    openPerson: (href) => nav.push(href),
    retry: tooMany
      ? null
      : () => {
          void keyword.refetch();
          if (refined.isError) void refined.refetch();
        },
    copy: networkCopy,
  };
}

/** My own asks as I wrote them, without the greeting, the newest first. Those without a tag matched nobody when I searched. */
function myAsks(requests: readonly InboxRequest[]): string[] {
  return newestFirst(requests.filter((r) => r.role === 'requester' && r.tags.length > 0)).map((r) => askPreview(r.message, r.mutual.first_name));
}
