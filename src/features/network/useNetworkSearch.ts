// The search bar on Network and its results.
//
// First my own people, found on this phone as I type (names, tags, my lines). Then two answers from
// the server, each asked for once typing rests: the words themselves after 400 ms (two letters after
// 700, one never), and after 700 ms AI, for someone who said yes to it, names tags that fit the ask;
// if any is new, a second search adds its people without moving a row that is on screen. Return, or
// an example, searches at once. A search that nobody waits for any more is dropped on its way, and
// none is kept on the device (src/lib/contract/cached.ts).
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';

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
import { errorText } from '@/lib/errors';
import { tidy } from '@/lib/format';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { useDebounced } from '@/lib/useDebounced';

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
  searchSpoken,
  searchVM,
  tagsToAdd,
  type DirectRowVM,
  type ThroughRowVM,
} from './model';
import { findMine } from './people';
import { useKeptAsksQuery, useNetworkQuery } from './queries';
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
  /** Up to two asks of my own from before, then fixed ones. They stay the same while the bar is open. */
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
  /** "Sam", "1 person can help", a filled "Ask Sam" pill that opens the Ask popup with askTarget. */
  through: ThroughRowVM[];
  /** Name, tags, an outlined "Message" pill: message(row.id). Name or avatar: openPerson(row.href). */
  direct: DirectRowVM[];
  /** The server's answer is on its way, or did not come: a line under my own people. */
  rest: { state: 'loading' } | { state: 'offline' | 'error'; line: string } | null;
  noResults: NoMatchModel | null;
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
  /** Run the failed search again (with status 'error'). */
  retry: () => void;
  copy: typeof networkCopy;
};

/** Nobody matches: two ways on. */
export type NoMatchModel = {
  title: string;
  body: string;
  /** "Ask someone anyway", with the words kept. Null while there is nobody to ask. */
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
  const trimmed = tidy(text);
  const now = sent === trimmed && canSearch(trimmed);
  const quick = useDebounced(trimmed, SEARCH_AFTER_MS);
  const slow = useDebounced(trimmed, SLOW_MS);
  const searched = now ? trimmed : isSearch(quick) ? quick : canSearch(slow) ? slow : '';
  const aiText = now ? trimmed : slow;
  const chat = useOpenDirectChat();
  const network = useNetworkQuery();
  const contacts = useMyLines(network.data ?? NOBODY);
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
  const aiTags = useQuery({
    queryKey: queryKeys.searchAiTags(aiText),
    queryFn: ({ signal }) => withAiCap(() => api.ai.tagsFromAsk(aiText, { signal })),
    enabled: wantsAi && (now || isSearch(aiText)),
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
  const mine = useMemo(() => (active ? findMine(contacts, trimmed) : NOBODY), [active, contacts, trimmed]);
  const view = useMemo(() => searchVM(merged, trimmed, mine), [merged, trimmed, mine]);

  const refining = active && wantsAi && (trimmed !== aiText || aiTags.isFetching || (newTags.length > 0 && refined.isFetching));
  const failed = keyword.isError && searched === trimmed;
  let server: NetworkSearchModel['status'] = 'searching';
  if (merged) server = 'ready';
  else if (offline) server = 'offline';
  else if (failed) server = 'error';
  let status: NetworkSearchModel['status'] = 'idle';
  if (active) status = mine.length > 0 ? 'ready' : server;
  const error = failed ? errorText(keyword.error, 'load') : null;
  let rest: NetworkSearchModel['rest'] = null;
  if (status === 'ready' && server === 'searching') rest = { state: 'loading' };
  else if (status === 'ready' && server === 'offline') rest = { state: 'offline', line: OFFLINE_LINE };
  else if (status === 'ready' && server === 'error') rest = { state: 'error', line: error ?? '' };

  const empty = status === 'ready' && view.through.length === 0 && view.direct.length === 0;
  const settled = searched === trimmed && !keyword.isFetching && !refining;
  const words = { message: trimmed, tags: [...(merged?.tags ?? [])] };
  const already = keptWith(kept.data, trimmed);
  const openKept = () => nav.push(routes.asks);
  const { noMatch } = networkCopy;
  const keptLine = already ? noMatch.keptUntil(untilLine(already.closes_at, new Date())) : null;

  const change = (value: string) => {
    chat.clearError();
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
      if (!expanded) setExamples(exampleAsks(myAsks([...(inbox.data ?? []), ...(past.data ?? [])])));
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
    direct: view.direct,
    rest,
    noResults:
      empty && settled
        ? {
            title: noMatch.title,
            body: keptLine ?? noMatch.body,
            askAnyone: contacts.some((c) => c.kind === 'met') ? () => askSomeone(words) : null,
            keep: already ? null : () => keep(words, { onError: (line) => toast.show(line) }),
            openKept,
          }
        : null,
    spoken: status !== 'ready' || !settled ? null : empty && keptLine ? keptLine : searchSpoken(view),
    error: status === 'error' ? error : null,
    message: (contactId) => chat.open(contactId),
    messagePendingId: chat.pendingId,
    messageError: chat.error,
    openPerson: (href) => nav.push(href),
    retry: () => {
      void keyword.refetch();
      if (refined.isError) void refined.refetch();
    },
    copy: networkCopy,
  };
}

/** My own asks as I wrote them, without the greeting, the newest first. */
function myAsks(requests: readonly InboxRequest[]): string[] {
  return newestFirst(requests.filter((r) => r.role === 'requester')).map((r) => askPreview(r.message, r.mutual.first_name));
}
