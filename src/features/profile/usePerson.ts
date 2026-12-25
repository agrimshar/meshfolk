// The page of someone in my network: a connection I met (usePerson, /person/<id>) and a contact
// I was introduced to (useIntroducedContact, /intro/<id>). Each sends the other kind on to its own
// route. Both give <PersonPage> the same model:
//
// status          'unavailable' for a person I may not see (also right after a block, whatever is
//                 cached) and for an id that is not a uuid (no request). 'error' only for somebody this
//                 phone knows nothing about: a person from my network list is drawn from that list.
// note            my private line: InlineNote's value, save, prompt, suggestion, and `line` while only
//                 this phone has it.
// story           the Timeline's entries; showAll() while some are folded, else null.
// actions         one or two buttons, the way they stand, from the left; one is filled. To ask is what the
//                 page of somebody I met is for, so that is the filled one, on the right. While an ask is
//                 open that place says so, and Message is filled.
// askAgain        for some hours after an ask that is over: when I may ask again, over Message alone.
// popup, menu     the menu and what it opens. After a block or a removal the page closes.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';

import type { TimelineEntry } from '@/components';
import { useSession } from '@/features/auth/session';
import { useOpenDirectChat } from '@/features/chat/open';
import { useLastPlace, useNote, useStory } from '@/features/memory/hooks';
import { placeForPage, storyCopy, storyEntries, storyFromContact } from '@/features/memory/model';
import { useAskButton } from '@/features/network/hooks';
import type { AskTarget } from '@/features/network/model';
import { useNetworkQuery } from '@/features/network/queries';
import type { SafetyPerson } from '@/features/safety/hooks';
import { profileMenuCopy } from '@/features/safety/model';
import type { ContactProfile } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';
import { isRouteId } from '@/lib/routes';

import { pageOf, personCopy, personVM, profileFromNetwork, type PageStatus, type PersonVM } from './personModel';

export type PersonPopup = 'menu' | 'ask' | 'request' | 'report' | 'block' | 'remove' | null;

export type PageAction = {
  label: string;
  accessibilityLabel?: string;
  onPress: () => void;
  loading?: boolean;
  /** `filled`: the one filled button of the page. `done`: a check and no fill, it is done and waits. Else tonal. */
  look?: 'filled' | 'done';
};

export type PersonPageModel = {
  status: PageStatus;
  error: string | null;
  /** Load the page again ("Try again" after a failed load). */
  retry: () => void;
  back: () => void;
  copy: typeof personCopy;
  person: PersonVM | null;
  note: { value: string | null; save: (text: string) => Promise<void>; line: string | null; prompt?: string; suggestion: { label: string; text: string } | null };
  story: { title: string; label: string; entries: TimelineEntry[]; moreLabel: string; showAll: (() => void) | null };
  actions: PageAction[];
  /** In the place of the ask, while I may not ask them again yet: "Ask again at 9:40 PM". `label`: said aloud, with their name. */
  askAgain: { text: string; label: string } | null;
  /** Why the chat did not open, or why there is no way to it yet. */
  actionError: string | null;
  popup: PersonPopup;
  openMenu: () => void;
  closePopup: () => void;
  menu: ReturnType<typeof profileMenuCopy> & { openRemove: () => void; openReport: () => void; openBlock: () => void };
  safetyPerson: SafetyPerson | null;
  /** After a block or a removal: back to the screen underneath, or Network. */
  leave: () => void;
  /** For the Ask popup, while they can introduce me. */
  askTarget: AskTarget | null;
  /** My open ask to them, for the request popup. */
  requestId: string | null;
};

const NOT_ALLOWED = { code: 'not_allowed' } as const;

/** Everything the two pages share. `kind`: whose page this is; the other kind is not drawn. */
function usePage(id: string, kind: ContactProfile['kind']) {
  const { status: session, profile: me } = useSession();
  const network = useNetworkQuery();
  const validId = isRouteId(id);
  const contact = validId ? network.data?.find((c) => c.id === id) : undefined;
  // Drawn at once from the network list; their sentence follows.
  const known = useMemo(() => contact && profileFromNetwork(contact), [contact]);
  const q = useQuery({
    queryKey: queryKeys.profile(id),
    queryFn: () => api.getProfile(id),
    enabled: session === 'ready' && validId,
    placeholderData: known,
  });
  // Each time the page comes to the front, however new its copy: we may have met again a moment ago.
  const client = useQueryClient();
  const load = useCallback(() => {
    for (const queryKey of [queryKeys.profile(id), queryKeys.story(id)]) void client.refetchQueries({ queryKey, exact: true, type: 'active' }, { cancelRefetch: false });
  }, [client, id]);
  useFocusEffect(load);
  const { status, data } = pageOf(q, known, validId);
  const loaded = q.data !== undefined && !q.isPlaceholderData;
  const failed = !loaded && q.isError;

  // Met since, or known by the other route: that page.
  const elsewhere = data && (loaded || failed) && data.kind !== kind ? data.kind : null;
  useEffect(() => {
    if (elsewhere) nav.replace(elsewhere === 'met' ? routes.person(id) : routes.intro(id));
  }, [elsewhere, id]);

  const mine = data?.kind === kind ? data : undefined;
  const name = mine?.first_name ?? '';
  const chat = useOpenDirectChat();
  const [popup, setPopup] = useState<PersonPopup>(null);
  const [allDays, setAllDays] = useState(false);
  const [openedAt] = useState(() => Date.now());

  const { value, save, line } = useNote(id, mine?.note ?? null);
  const { last } = useLastPlace();
  const place = mine?.kind === 'met' ? placeForPage(last, id, mine.connected_at, openedAt) : null;
  const facts = useStory(id, mine && storyFromContact(mine));
  const { entries, folded } = storyEntries(facts, { name, met: kind === 'met', all: allDays });

  const page = {
    status: status === 'ready' && !mine ? ('loading' as const) : status,
    error: status === 'unavailable' ? errorText(NOT_ALLOWED, 'person') : status === 'error' ? errorText(q.error, 'person') : null,
    retry: load,
    back: () => nav.back(routes.network),
    copy: personCopy,
    person: mine ? personVM(mine, me?.tags ?? [], !loaded && q.fetchStatus === 'fetching') : null,
    note: { value, save, line, prompt: kind === 'introduced' ? personCopy.introducedPrompt(name) : undefined, suggestion: place ? { label: place, text: place } : null },
    story: {
      title: storyCopy.title,
      label: storyCopy.label(name),
      entries,
      moreLabel: storyCopy.more,
      showAll: folded ? () => setAllDays(true) : null,
    },
    actionError: chat.error ?? (failed && kind === 'introduced' ? errorText(q.error, 'load') : null),
    popup,
    openMenu: () => setPopup('menu'),
    closePopup: () => setPopup(null),
    menu: {
      ...profileMenuCopy(name),
      openRemove: () => setPopup('remove'),
      openReport: () => setPopup('report'),
      openBlock: () => setPopup('block'),
    },
    safetyPerson: mine ? { id, firstName: name } : null,
    leave: () => nav.back(routes.network),
  } satisfies Partial<PersonPageModel>;

  const message: PageAction = { label: personCopy.message, onPress: () => chat.open(id), loading: chat.pendingId === id };
  const retry: PageAction | null = failed ? { label: personCopy.retry, onPress: page.retry, loading: q.isFetching } : null;
  return { page, data: mine, loaded, message, retry, setPopup };
}

export function usePerson(id: string): PersonPageModel {
  const { page, data, message, setPopup } = usePage(id, 'met');
  const name = data?.first_name ?? '';
  const ask = useAskButton({ id, firstName: name }, 'profile');
  const { state } = ask;
  // Only while they can introduce me (they removed me: no Ask at all, and nothing says why).
  const canAsk = data?.can_introduce ?? false;
  const again = canAsk && state.kind === 'cooldown';

  return {
    ...page,
    actions:
      !canAsk || again
        ? [{ ...message, look: 'filled' }]
        : state.kind === 'asked'
          ? [
              { ...message, look: 'filled' },
              { label: ask.label, accessibilityLabel: ask.accessibilityLabel, look: 'done', onPress: () => setPopup('request') },
            ]
          : // The name stands above in the largest type: a long one would break the button.
            [message, { label: personCopy.ask, accessibilityLabel: ask.accessibilityLabel, look: 'filled', onPress: () => setPopup('ask') }],
    askAgain: again ? { text: ask.label, label: ask.accessibilityLabel } : null,
    askTarget: data && canAsk ? { mutual: { id, firstName: name, face: data.avatar }, count: null, ask: '', tags: [] } : null,
    requestId: state.kind === 'asked' ? state.requestId : null,
  };
}

export function useIntroducedContact(id: string): PersonPageModel {
  const { page, data, loaded, message, retry } = usePage(id, 'introduced');
  const group = data?.intro_conversation_id;

  // The network list does not say which chat we share, so there is no way to it until the page has loaded.
  let main: PageAction | null = retry;
  if (data && loaded) {
    // I left the group: just the two of us.
    main = group ? { label: personCopy.openGroupChat, onPress: () => nav.push(routes.chat(group)) } : message;
  }
  return {
    ...page,
    actions: data && main ? [{ label: personCopy.showCode, onPress: () => nav.dismissTo(routes.meet) }, { ...main, look: 'filled' }] : [],
    askAgain: null,
    askTarget: null,
    requestId: null,
  };
}
