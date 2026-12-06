// Network: the bloom, All people, search and the Ask popup.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useNetwork()             Network (06, 07, 09, 35, 52, 59). { status ('loading' | 'error' |
//                          'empty' | 'ready'), myFace, bloom { people (pass to <NetworkGraph
//                          people>), petals, ribbonCount }, openPerson(id) (NetworkGraph
//                          onPressPerson), openProfile() (NetworkGraph onPressMe, the avatar
//                          in the search bar, the avatar next to the title), openAllPeople(),
//                          copy (labels, empty state), error,
//                          retry() }. With status 'empty' show <EmptyState scene="alone"
//                          title={copy.empty.title} body={copy.empty.body}/>, no graph.
// useNetworkSearch()       The search bar and its results (10, 19, 53). { text, setText,
//                          clear(), active (true: results replace the bloom), expanded (the
//                          bar is open: from focus until close()), open() (the field's
//                          onFocus), close() (Cancel, scrim, Escape, Android back: clears
//                          the text and closes), showExamples (expanded and no text: show the
//                          scrim and SearchPanel), fillExample(text) (an example chip),
//                          status ('idle'
//                          | 'searching' | 'ready' | 'error'), chips (matched tags, TagChip
//                          tone "match"), refining (true: chips show the quiet refining
//                          state; results stay tappable), through (ThroughRowVM[]: "Sam" /
//                          "1 person can help" / filled "Ask Sam" pill), direct (DirectRowVM[]:
//                          name / tags / outlined "Message" pill), noResults ({ title, body }
//                          or null), error, retry() (runs the failed search again),
//                          messageError (line when a Message pill could not open the chat, or
//                          null; cleared on the next try or a text change), copy (section
//                          labels, caption) }.
//                          The caption "Names stay private. ..." shows under the results card
//                          whenever there is at least one row.
//                          Ask pill: open the Ask popup with row.askTarget. Message pill:
//                          message(row.id). Name or avatar: openPerson(row.href).
// usePeople()              All people (08). { query, setQuery, rows (PersonRowVM[]: weakTie
//                          rows get the dashed ring), status, noMatch (line or null), copy,
//                          open(row), error (load line or null), retry(), empty (true: loaded
//                          and no connections at all, so show the empty state; no need for
//                          useNetwork()) }.
//                          useNetwork() and usePeople() fetch the network again each time
//                          their screen gains focus; the cached list shows meanwhile.
// useAskPopup(target, { onClose })
//                          Ask for an introduction (20, 61). { title "Ask Sam", chain
//                          { myFace, mutualFace, mutualName } for <IntroChain>, countLine,
//                          message, setMessage, drafted (Field variant "line" with
//                          drafted={drafted}: the pencil shows while the text is the
//                          untouched draft), fieldLabel, placeholder, sendLabel "Send to
//                          Sam", canSend, sending, error, send(), closeLabel,
//                          fromProfile, ask, setAsk, askLabel and askPlaceholder "What do
//                          you need?", speech (<Field speech> on the ask field only), chips
//                          (suggested asks, up to 3, while the ask is empty), pickChip(text),
//                          showDraft (search: always; profile: once the ask has text),
//                          limitLine (the total or daily limit line that holds Send, or
//                          null) }. send() closes
//                          the popup and opens Inbox on Requests (frame 21); the next ask to
//                          the same person starts from a fresh draft. Button "Send to Sam"
//                          is the filled button (light haptic on press).
// useAskButton(mutual, where)
//                          The Ask pill on a search row (where 'search') and "Ask Sam for
//                          help" on a profile ('profile') (fixes F24). { label, accessibilityLabel,
//                          variant, disabled, state (AskState: 'ask' | 'asked' with requestId
//                          | 'cooldown' with until) }. <AskButton> draws it.
// ────────────────────────────────────────────────────────────────────────────────────────
import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import { useSession } from '@/features/auth/session';
import { useOpenDirectChat } from '@/features/chat/open';
import { aiStaleTime, aiText, withAiCap } from '@/lib/ai';
import type { AskStatus } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorCode, errorText } from '@/lib/errors';
import { HOUR, tidy } from '@/lib/format';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { cutAtWord, useSpeechInput, type SpeechInput } from '@/lib/speech';
import { useDebounced } from '@/lib/useDebounced';

import {
  askButtonVM,
  askChips,
  askCopy,
  askCountLine,
  askInput,
  askLimitLine,
  askState,
  bloom,
  fallbackIntroDraft,
  MAX_ASK,
  mergeSearch,
  networkCopy,
  nextAskChange,
  peopleRows,
  searchVM,
  type AskButtonVM,
  type AskState,
  type AskTarget,
  type Bloom,
  type DirectRowVM,
  type PersonRowVM,
  type ThroughRowVM,
} from './model';
import { useNetworkQuery } from './queries';

export type { AskState, AskTarget, Bloom, BloomPerson, DirectRowVM, PersonRowVM, ThroughRowVM } from './model';

export type NetworkModel = {
  status: 'loading' | 'error' | 'empty' | 'ready';
  myFace: number;
  bloom: Bloom;
  openPerson: (id: string) => void;
  openProfile: () => void;
  openAllPeople: () => void;
  copy: typeof networkCopy;
  error: string | null;
  retry: () => void;
};

/**
 * The network list is fetched again each time its screen (Network, All people) gains focus,
 * whatever its age: a block reaches the blocked person as no event, so only a fetch drops the
 * blocker. The cached list stays on screen until the answer comes (no spinner over a list that
 * is already there); a fetch already running is joined, not repeated.
 */
function useNetworkOnFocus() {
  const { status } = useSession();
  const query = useNetworkQuery();
  const { refetch } = query;
  const ready = status === 'ready';
  useFocusEffect(
    useCallback(() => {
      if (ready) void refetch({ cancelRefetch: false });
    }, [ready, refetch]),
  );
  return query;
}

export function useNetwork(): NetworkModel {
  const { profile } = useSession();
  const query = useNetworkOnFocus();
  const contacts = query.data;
  const view = useMemo(() => bloom(contacts ?? []), [contacts]);

  let status: NetworkModel['status'] = 'loading';
  if (contacts) status = contacts.length === 0 ? 'empty' : 'ready';
  else if (query.isError) status = 'error';

  return {
    status,
    myFace: profile?.avatar ?? 0,
    bloom: view,
    openPerson: (id) => {
      const contact = contacts?.find((c) => c.id === id);
      nav.push(contact?.kind === 'introduced' ? routes.intro(id) : routes.person(id));
    },
    openProfile: () => nav.push(routes.profile),
    openAllPeople: () => nav.push(routes.people),
    copy: networkCopy,
    error: query.isError && !contacts ? errorText(query.error, 'load') : null,
    retry: () => void query.refetch(),
  };
}

export type PeopleModel = {
  query: string;
  setQuery: (value: string) => void;
  rows: PersonRowVM[];
  status: 'loading' | 'error' | 'ready';
  noMatch: string | null;
  copy: typeof networkCopy;
  open: (row: PersonRowVM) => void;
  back: () => void;
  /** The load line while status is 'error', else null. */
  error: string | null;
  /** Load the list again (after an error). */
  retry: () => void;
  /** Loaded, and I have no connections at all (whatever the query): show the empty state. */
  empty: boolean;
};

export function usePeople(): PeopleModel {
  const [query, setQuery] = useState('');
  const network = useNetworkOnFocus();
  const rows = useMemo(() => peopleRows(network.data ?? [], query), [network.data, query]);
  const status: PeopleModel['status'] = network.data ? 'ready' : network.isError ? 'error' : 'loading';
  return {
    query,
    setQuery,
    rows,
    status,
    noMatch: status === 'ready' && query.trim() && rows.length === 0 ? networkCopy.noNameMatch : null,
    copy: networkCopy,
    open: (row) => nav.push(row.href),
    back: () => nav.back(routes.network),
    error: status === 'error' ? errorText(network.error, 'load') : null,
    retry: () => void network.refetch(),
    empty: status === 'ready' && (network.data?.length ?? 0) === 0,
  };
}

export type NetworkSearchModel = {
  text: string;
  setText: (value: string) => void;
  clear: () => void;
  active: boolean;
  /** The bar is open (fixes handoff F8): from focus until close(). */
  expanded: boolean;
  /** The field got focus: open the bar. */
  open: () => void;
  /** Cancel, the scrim, Escape, Android back: clear the text and close the bar. */
  close: () => void;
  /** Open with no text: the scrim and the panel with the example asks. */
  showExamples: boolean;
  /** An example chip: its words become the ask. */
  fillExample: (text: string) => void;
  status: 'idle' | 'searching' | 'ready' | 'error';
  chips: { tag: string; label: string }[];
  refining: boolean;
  through: ThroughRowVM[];
  direct: DirectRowVM[];
  noResults: { title: string; body: string } | null;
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

const NO_TAGS: string[] = [];

/**
 * Search as the handoff's Journey 2 describes: keyword results at once (250 ms after typing
 * stops), AI maps the ask to existing tags in parallel (600 ms, capped at 4 s), and the
 * refined results are merged in without moving rows already on screen.
 */
export function useNetworkSearch(): NetworkSearchModel {
  const { status: session } = useSession();
  const ready = session === 'ready';
  const [text, setTextState] = useState('');
  const [expanded, setExpanded] = useState(false);
  const trimmed = tidy(text);
  const keywordText = useDebounced(trimmed, 250);
  const aiText = useDebounced(trimmed, 600);
  const chat = useOpenDirectChat();

  // Results are never fresh for long: a text typed again shows its cached results at once
  // and fetches them again (an accepted intro or a block changes them with no event here).
  const keyword = useQuery({
    queryKey: queryKeys.search(keywordText, []),
    queryFn: () => api.searchNetwork({ text: keywordText }),
    enabled: ready && keywordText.length > 0,
    placeholderData: keepPreviousData,
    staleTime: 0,
  });

  // The answer is cached as the AI gave it: a good one for good, 'unavailable' (a timeout, a
  // cold start, the hourly limit) only until this ask is typed again. A cache entry from
  // before, a bare tag list, is not 'ok' and is asked again.
  const aiTags = useQuery({
    queryKey: queryKeys.searchAiTags(aiText),
    queryFn: () => withAiCap(() => api.ai.tagsFromAsk(aiText)),
    enabled: ready && aiText.length >= 3,
    staleTime: aiStaleTime,
    retry: false,
  });
  const aiAnswer = aiTags.data?.status === 'ok' ? aiTags.data.data : NO_TAGS;
  const refinedTags = aiText === keywordText ? aiAnswer : NO_TAGS;

  const refined = useQuery({
    queryKey: queryKeys.search(aiText, refinedTags),
    queryFn: () => api.searchNetwork({ text: aiText, tags: refinedTags }),
    enabled: ready && refinedTags.length > 0,
    staleTime: 0,
  });

  const active = trimmed.length > 0;
  const merged = useMemo(
    () => mergeSearch(keyword.data, refinedTags.length > 0 ? refined.data : undefined),
    [keyword.data, refined.data, refinedTags.length],
  );
  const view = useMemo(() => searchVM(merged, keywordText), [merged, keywordText]);

  const refining =
    active && (trimmed !== aiText || aiTags.isFetching || (refinedTags.length > 0 && refined.isFetching));
  let status: NetworkSearchModel['status'] = 'idle';
  if (active) {
    if (merged) status = 'ready';
    else if (keyword.isError) status = 'error';
    else status = 'searching';
  }
  const empty = status === 'ready' && view.through.length === 0 && view.direct.length === 0;

  return {
    text,
    setText: (value) => {
      chat.clearError();
      setTextState(askInput(value));
    },
    clear: () => {
      chat.clearError();
      setTextState('');
    },
    active,
    expanded,
    open: () => setExpanded(true),
    close: () => {
      chat.clearError();
      setTextState('');
      setExpanded(false);
    },
    showExamples: expanded && !active,
    fillExample: (example) => {
      chat.clearError();
      setTextState(askInput(example));
      setExpanded(true);
    },
    status,
    chips: view.chips,
    refining,
    through: view.through,
    direct: view.direct,
    noResults: empty && !refining && !keyword.isFetching ? networkCopy.noResults : null,
    error: status === 'error' ? errorText(keyword.error, 'load') : null,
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

/** My ask status is fetched again when older than this, when an Ask pill or the Ask popup mounts. */
const ASK_STATUS_STALE_MS = 15 * 1000;

/**
 * My limits on asking (fixes F24), with the time they are read against. When a cooldown or
 * the daily limit ends, `now` moves on and the status is fetched again, so "Ask again at
 * 9:40" turns back into "Ask Sam" on time with nothing pressed. Fetched again also after a
 * send, a limit error, a cancel and an accept (intro_accepted, src/lib/realtime.ts).
 */
export function useAskStatus(): { status: AskStatus | undefined; now: Date } {
  const { status: session } = useSession();
  const client = useQueryClient();
  const query = useQuery({
    queryKey: queryKeys.askStatus,
    queryFn: () => api.getAskStatus(),
    enabled: session === 'ready',
    staleTime: ASK_STATUS_STALE_MS,
  });
  const [now, setNow] = useState(() => new Date());
  const next = nextAskChange(query.data, now);
  useEffect(() => {
    if (next === null) return undefined;
    // A second late, so the server agrees; at most an hour at a time (a phone that slept).
    const wait = Math.min(Math.max(next - Date.now(), 0) + 1000, HOUR);
    const t = setTimeout(() => {
      setNow(new Date());
      void client.invalidateQueries({ queryKey: queryKeys.askStatus });
    }, wait);
    return () => clearTimeout(t);
  }, [next, client]);
  return { status: query.data, now };
}

export type AskButtonModel = AskButtonVM & { state: AskState };

/** The Ask pill (search) or "Ask Sam for help" (profile) for one person (fixes F24). */
export function useAskButton(mutual: { id: string; firstName: string }, where: 'search' | 'profile'): AskButtonModel {
  const { status, now } = useAskStatus();
  const state = askState(status, mutual.id, now);
  return { ...askButtonVM(state, mutual.firstName, where, now), state };
}

export type AskPopupModel = {
  title: string;
  chain: { myFace: number; mutualFace: number; mutualName: string };
  chainLabel: string;
  countLine: string;
  message: string;
  setMessage: (value: string) => void;
  drafted: boolean;
  fieldLabel: string;
  placeholder: string;
  sendLabel: string;
  canSend: boolean;
  sending: boolean;
  error: string | null;
  send: () => void;
  closeLabel: string;
  /** Opened from a profile (fixes F23): the ask field, its chips, then the draft. */
  fromProfile: boolean;
  ask: string;
  setAsk: (value: string) => void;
  askLabel: string;
  askPlaceholder: string;
  /** Voice input for the ask field (brief 06): pass to <Field speech> there only. */
  speech: SpeechInput;
  /** Suggested asks (up to 3; none while the ask has text, or with no topics). */
  chips: string[];
  pickChip: (text: string) => void;
  /** Show the drafted message and Send: from search always, from a profile once the ask has text. */
  showDraft: boolean;
  /** "You have 5 open requests. Cancel one to ask again." or the daily line; Send is held. */
  limitLine: string | null;
};

const NO_TOPICS: string[] = [];

/**
 * The Ask popup. The draft appears at once (a plain fallback), and the AI draft replaces it
 * if it arrives within 4 s and the person has not typed. Nothing is sent without "Send to Sam".
 *
 * From a profile (fixes F23) there is no ask yet: the popup asks "What do you need?" (typed
 * or spoken; the words go in as heard) and offers up to 3 suggested asks from the topics the
 * mutual's contacts hold (get_ask_topics, then suggest_asks; without AI the top 3 tags as
 * "Someone who knows fundraising"; no topics, no chips). Once the ask has text the draft
 * follows it (draft_intro, 600 ms after typing stops), then Send. Send and the chips wait
 * while the mic is busy. A total or daily limit (getAskStatus) holds Send with its line.
 */
export function useAskPopup(target: AskTarget | null, options: { onClose: () => void }): AskPopupModel {
  const { profile, status: session } = useSession();
  const ready = session === 'ready';
  const client = useQueryClient();
  const name = target?.mutual.firstName ?? '';
  const mutualId = target?.mutual.id ?? '';
  const fromProfile = Boolean(target && target.count === null);
  const targetKey = target ? `${target.mutual.id}|${target.ask}|${target.tags.join(',')}` : '';
  // What the person typed, and the last error, belong to one target: a new target starts clean.
  const [typed, setTyped] = useState<{ key: string; text: string } | null>(null);
  const [asked, setAsked] = useState<{ key: string; text: string } | null>(null);
  const [failure, setFailure] = useState<{ key: string; text: string } | null>(null);
  const [sending, setSending] = useState(false);
  const { status: askStatus, now } = useAskStatus();

  const ask = asked && asked.key === targetKey ? asked.text : '';
  const setAskState = (text: string) => setAsked({ key: targetKey, text: text.slice(0, MAX_ASK) });
  const speech = useSpeechInput({ onResult: (text) => setAskState(cutAtWord(text, MAX_ASK)) });

  // The ask the draft is written from: the search text, or (profile) the ask field once it
  // has stopped changing.
  const settledAsk = useDebounced(tidy(ask), 600);
  const draftAsk = fromProfile ? settledAsk : (target?.ask ?? '');
  const draft = useQuery({
    queryKey: queryKeys.introDraft(mutualId, draftAsk),
    queryFn: () => withAiCap(() => api.ai.draftIntro({ ask: draftAsk, mutual_first_name: name })),
    enabled: ready && Boolean(target) && draftAsk.length > 0,
    staleTime: aiStaleTime,
    retry: false,
  });

  // Suggested asks (profile only): the topics, then AI's asks from them.
  const topics = useQuery({
    queryKey: queryKeys.askTopics(mutualId),
    queryFn: () => api.getAskTopics(mutualId),
    enabled: ready && fromProfile,
    retry: false,
  });
  const topicList = topics.data ?? NO_TOPICS;
  const suggested = useQuery({
    queryKey: queryKeys.suggestedAsks(mutualId, topicList),
    queryFn: () =>
      withAiCap(() =>
        api.ai.suggestAsks({ mutual_first_name: name, tags: topicList, ...(profile?.bio ? { sentence: profile.bio } : {}) }),
      ),
    enabled: ready && fromProfile && topicList.length > 0,
    staleTime: aiStaleTime,
    retry: false,
  });
  const chipsReady = topicList.length > 0 && suggested.data !== undefined;
  const chips =
    fromProfile && tidy(ask).length === 0 && chipsReady
      ? askChips(suggested.data?.status === 'ok' ? suggested.data.data : null, topicList)
      : NO_TOPICS;

  const mine = typed && typed.key === targetKey ? typed.text : null;
  // From a profile the AI draft counts only while it was written from the ask on screen.
  const drafting = !fromProfile || settledAsk === tidy(ask) ? aiText(draft.data) : null;
  const sourceAsk = fromProfile ? ask : (target?.ask ?? '');
  const hasAsk = Boolean(target && (tidy(sourceAsk).length > 0 || target.tags.length > 0));
  const message = mine ?? drafting ?? (target ? fallbackIntroDraft(sourceAsk, name, target.tags) : '');
  const drafted = mine === null && (drafting !== null || hasAsk);
  const error = failure && failure.key === targetKey ? failure.text : null;
  const setMessageState = (text: string) => setTyped({ key: targetKey, text });
  const setError = (text: string | null) => setFailure(text === null ? null : { key: targetKey, text });
  const showDraft = !fromProfile || tidy(ask).length > 0;
  const limitLine = askLimitLine(askStatus, now);

  const body = tidy(message);
  const canSend =
    Boolean(target) && showDraft && body.length > 0 && body.length <= MAX_ASK && !sending && !speech.busy && !limitLine;

  return {
    title: `Ask ${name}`,
    chain: { myFace: profile?.avatar ?? 0, mutualFace: target?.mutual.face ?? 0, mutualName: name },
    chainLabel: `You, then ${name}, then someone they know`,
    countLine: askCountLine(name, target?.count ?? null),
    message,
    setMessage: (value) => {
      setError(null);
      setMessageState(value);
    },
    drafted,
    fieldLabel: drafted ? `Your message to ${name}, drafted for you. Edit anything.` : `Your message to ${name}`,
    placeholder: askCopy.placeholder,
    sendLabel: `Send to ${name}`,
    canSend,
    sending,
    error,
    send: () => {
      if (!target || !canSend) return;
      setSending(true);
      setError(null);
      api
        .createIntroRequest({ mutual_id: target.mutual.id, message: body, tags: target.tags })
        .then(() => {
          // Sent: the next ask to this person starts from a fresh draft, not this edit. No
          // optimistic row: Inbox refetches, so an ask the server already had (it returns the
          // open request's id for an identical ask) shows once. The ask status changes too:
          // this person's pill now reads "Asked".
          setTyped(null);
          setAsked(null);
          void client.invalidateQueries({ queryKey: queryKeys.inbox });
          void client.invalidateQueries({ queryKey: queryKeys.askStatus });
          options.onClose();
          nav.push(`${routes.inboxRequests}&at=${Date.now()}`);
        })
        .catch((e: unknown) => {
          setError(errorText(e, 'ask'));
          // A limit the status did not show yet: fetch it, so the pill and the line catch up.
          if (errorCode(e).startsWith('ask_')) void client.invalidateQueries({ queryKey: queryKeys.askStatus });
        })
        .finally(() => setSending(false));
    },
    closeLabel: askCopy.close,
    fromProfile,
    ask,
    setAsk: (value) => {
      setError(null);
      setAskState(value);
    },
    askLabel: askCopy.askField,
    askPlaceholder: askCopy.askField,
    speech,
    chips: speech.busy ? NO_TOPICS : chips,
    pickChip: (text) => {
      if (speech.busy) return;
      setError(null);
      setAskState(text);
    },
    showDraft,
    limitLine,
  };
}
