// Report, block, unblock and Remove from network. The popups live with the screen that opens
// them (Connection profile, chats); these hooks hold their state and do the work.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useReport(person, { onClose, onBlocked?, message? })   Report popup (39), from the profile menu
//   (38), the group chat menu (41, 42), the direct chat menu (F14), and with `message` ({ id, text })
//   from one message in a chat; with `linkAsk` for whoever asks to connect through my code. Form: { title, body, quote ({ by, text } of the message, or null),
//   question, reasons ({ key, label, sub, selected, select() }[]: an OptionGroup of
//   rows; none is picked at first, and none is needed), noteLabel, note, setNote, alsoBlockLabel, alsoBlock,
//   toggleAlsoBlock() (CheckRow), sendLabel ("Send report"; "Try again" after a failure that the
//   same press can repair), canSend, sending, error, send() }. After the
//   report is stored the popup changes in place (F6): sent ({ title "Report sent", body,
//   blocked ("You've also blocked Sam." or null), doneLabel "Done" }) and done(). close() is
//   what a scrim tap, Escape or Android back does: Done once sent, else onClose. Done closes,
//   then (when it blocked) calls onBlocked() and drops the person from every cached list.
//   One open popup stores at most one report: after a failed block, "Try again" only blocks,
//   and the error line starts "Report sent.".
// useBlock(person, { onClose, onBlocked? })    Block confirm (40). { title, body,
//   confirmLabel, cancelLabel, confirm(), pending, error } for <ConfirmPopup>.
//   A block (here or "Also block") drops the person's cached profile, also from storage,
//   and takes them out of every cached list (forgetBlocked): /person/<id> then shows
//   "This person isn't in your network." with no extra work in the screen.
// useRemoveConnection(person, { onClose, onRemoved? })  Remove from network (F20). { title,
//   modes ({ key, label, sub, selected, select() }[]: an OptionGroup of rows),
//   confirmLabel "Remove", cancelLabel, confirm(), pending, error }. On success: warning
//   haptic, onClose(), onRemoved() (the caller's way out), the person leaves every cached
//   list (forgetRemoved; direct chats stay), then the toast "Removed Sam.".
// useBlockedCount()                            "Blocked people" in Settings (F7): "2", or null at 0
//   and before the list loads.
// useBlockedScreen()                           The Blocked screen (F7). { title, backLabel,
//   back(), body, status ('loading' | 'ready' | 'error'), rows (BlockedRowVM & { unblock(),
//   pending })[], empty ({ title, body } when ready with no rows, else null), error,
//   retry() }. Unblock has no confirm: the row goes, then the toast "Unblocked. Scan in
//   person to connect again.".
// profileMenuCopy(name)                        The profile menu's words (38): see model.ts.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { useToast } from '@/components';
import { useSession } from '@/features/auth/session';
import type {
  BlockedPerson,
  ChatListItem,
  NetworkContact,
  ReportReason,
  SearchResult,
  VouchCandidate,
} from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorCode, errorText } from '@/lib/errors';
import { haptics } from '@/lib/haptics';
import { nav, routes } from '@/lib/nav';
import { queryKeys } from '@/lib/queryKeys';

import {
  MAX_REPORT_NOTE,
  NO_REASON,
  REPORT_REASONS,
  REPORT_RETRY_LABEL,
  blockCopy,
  blockedCopy,
  blockedCount,
  blockedRow,
  canRetryReport,
  directChatsWith,
  networkWithout,
  removeCopy,
  reportCopy,
  reportFailureLine,
  reportSentCopy,
  reportSteps,
  searchWithout,
  type BlockedRowVM,
} from './model';

export { profileMenuCopy } from './model';

export type SafetyPerson = { id: string; firstName: string };

/**
 * After a block, an unblock or a removal every list that could show that person is stale.
 * Their profile is removed, not invalidated: a refetch that fails (blocked: not_allowed;
 * offline) keeps the old data, and the page would still draw it. Removing it also drops it
 * from the persisted cache, so a reload cannot bring it back.
 */
export function refreshAfterBlock(client: QueryClient, personId: string) {
  client.removeQueries({ queryKey: queryKeys.profile(personId), exact: true });
  client.removeQueries({ queryKey: queryKeys.story(personId) });
  for (const queryKey of [
    queryKeys.network,
    queryKeys.searchAll,
    queryKeys.inbox,
    queryKeys.pastRequests,
    queryKeys.inboxIntroductions,
    queryKeys.introductions,
    queryKeys.openThanks,
    queryKeys.chats,
    // In a group chat a block hides their messages, and an unblock brings them back.
    queryKeys.messagesAll,
    queryKeys.blocked,
    queryKeys.vouchCandidatesAll,
    queryKeys.storyAll,
    queryKeys.conversationAll,
    queryKeys.askStatus,
    queryKeys.askTopicsAll,
  ]) {
    void client.invalidateQueries({ queryKey });
  }
}

/**
 * After a removal (F20): take the person out of every cached list at once (network and All
 * people, search results, vouch candidates, AI drafts and ask topics for them), then refresh.
 * Direct chats stay: a one-way removal keeps the chat open, and a both-ways removal keeps its
 * history readable (the refetched chat has can_send false).
 */
export function forgetRemoved(client: QueryClient, personId: string) {
  client.setQueryData<NetworkContact[]>(queryKeys.network, (list) => networkWithout(list, personId));
  client.setQueriesData<SearchResult>({ queryKey: queryKeys.searchAll }, (r) => searchWithout(r, personId));
  client.setQueriesData<VouchCandidate[]>({ queryKey: queryKeys.vouchCandidatesAll }, (list) =>
    networkWithout(list, personId),
  );
  client.removeQueries({ queryKey: queryKeys.introDraftsFor(personId) });
  client.removeQueries({ queryKey: queryKeys.askTopics(personId), exact: true });
  client.removeQueries({ queryKey: queryKeys.suggestedAsksFor(personId) });
  refreshAfterBlock(client, personId);
}

/**
 * After a block: everything forgetRemoved does, and my direct chat with them goes too (the
 * server hides it from my Chats).
 */
export function forgetBlocked(client: QueryClient, personId: string) {
  const chats = client.getQueryData<ChatListItem[]>(queryKeys.chats);
  const gone = directChatsWith(chats, personId);
  if (gone.length > 0) {
    client.setQueryData<ChatListItem[]>(queryKeys.chats, (list) => list?.filter((c) => !gone.includes(c.id)));
    for (const id of gone) {
      client.removeQueries({ queryKey: queryKeys.conversation(id), exact: true });
      client.removeQueries({ queryKey: queryKeys.messages(id), exact: true });
    }
  }
  forgetRemoved(client, personId);
}

/** The report is stored and the block after it failed (`cause` is the block's error). */
class BlockStepError extends Error {
  constructor(readonly cause: unknown) {
    super('block failed after the report');
  }
}

/** One message in a chat, written by the person who is reported. */
export type ReportedMessage = { id: number; text: string };

export type ReportModel = {
  title: string;
  body: string;
  /** The message the report is about, as the person sees it; null for a report about the person. */
  quote: { by: string; text: string } | null;
  question: string;
  reasons: { key: ReportReason; label: string; sub?: string; selected: boolean; select: () => void }[];
  noteLabel: string;
  note: string;
  setNote: (text: string) => void;
  alsoBlockLabel: string;
  alsoBlock: boolean;
  toggleAlsoBlock: () => void;
  /** "Send report"; "Try again" after a failure (F6). */
  sendLabel: string;
  canSend: boolean;
  sending: boolean;
  error: string | null;
  send: () => void;
  /** The success state (F6), or null while the form shows. */
  sent: { title: string; body: string; blocked: string | null; doneLabel: string } | null;
  /** "Done": close; after a block, also leave the screen (onBlocked). */
  done: () => void;
  /** A scrim tap, Escape, Android back: Done once sent, else close. */
  close: () => void;
};

export function useReport(
  person: SafetyPerson | null,
  options: { onClose: () => void; onBlocked?: () => void; message?: ReportedMessage | null; linkAsk?: boolean; onReported?: () => void },
): ReportModel {
  const client = useQueryClient();
  const name = person?.firstName ?? '';
  const message = options.message ?? null;
  const copy = reportCopy(name, message !== null);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  // "Block Sam as well" starts ticked (frame 39).
  const [alsoBlock, setAlsoBlock] = useState(true);
  // This popup's report is stored: a retry after a failed block only blocks (reportSteps).
  const reported = useRef<string | null>(null);
  // The person this popup blocked, still to be dropped from the cache. The screen underneath
  // keeps showing them while "Report sent" is up; Done (or the popup going away) drops them.
  const toForget = useRef<string | null>(null);
  const [sent, setSent] = useState<{ blocked: boolean } | null>(null);

  // The popup went away without Done (the screen closed under it): drop the person now.
  useEffect(
    () => () => {
      if (toForget.current) forgetBlocked(client, toForget.current);
      toForget.current = null;
    },
    [client],
  );

  const mutation = useMutation({
    mutationFn: async (input: { id: string; reason: ReportReason; note: string; block: boolean }) => {
      if (options.linkAsk) {
        // The server finds the person behind the ask, and reports and blocks in one step.
        await api.reportLinkAsk({ id: input.id, reason: input.reason, note: input.note || undefined, block: input.block });
        return input;
      }
      const steps = reportSteps({ reported: reported.current === input.id, alsoBlock: input.block });
      if (steps.report) {
        const words = { reason: input.reason, note: input.note || undefined };
        // Before the block: a block hides the message, and one I cannot see cannot be reported.
        if (message) await api.reportMessage({ message_id: message.id, ...words });
        else await api.reportUser({ user_id: input.id, ...words });
        reported.current = input.id;
      }
      if (steps.block) {
        await api.blockUser(input.id).catch((cause: unknown) => {
          throw new BlockStepError(cause);
        });
      }
      return input;
    },
    onSuccess: (input) => {
      haptics.success();
      options.onReported?.();
      if (input.block) toForget.current = input.id;
      setSent({ blocked: input.block });
    },
  });

  const done = () => {
    const blocked = Boolean(sent?.blocked);
    const id = toForget.current;
    toForget.current = null;
    options.onClose();
    if (blocked) options.onBlocked?.();
    // After the way out, so the screen underneath does not change while it leaves.
    if (id) forgetBlocked(client, id);
  };

  const sentCopy = sent ? reportSentCopy(name, sent.blocked) : null;
  const failure = mutation.error;

  return {
    title: copy.title,
    body: copy.body,
    quote: message ? { by: copy.quote, text: message.text } : null,
    question: copy.question,
    reasons: REPORT_REASONS.map((r) => ({
      key: r.key,
      label: r.label,
      sub: r.key === reason ? r.sub : undefined,
      selected: r.key === reason,
      select: () => setReason(r.key),
    })),
    noteLabel: copy.noteLabel,
    note,
    setNote: (text) => setNote(text.slice(0, MAX_REPORT_NOTE)),
    alsoBlockLabel: copy.alsoBlock,
    alsoBlock,
    toggleAlsoBlock: () => setAlsoBlock((v) => !v),
    sendLabel: failure && canRetryReport(errorCode(failure instanceof BlockStepError ? failure.cause : failure)) ? REPORT_RETRY_LABEL : copy.send,
    canSend: Boolean(person) && !mutation.isPending,
    sending: mutation.isPending,
    error: failure
      ? failure instanceof BlockStepError
        ? reportFailureLine('block', errorCode(failure.cause), errorText(failure.cause, 'block'))
        : reportFailureLine('report', errorCode(failure), errorText(failure, 'report'))
      : null,
    send: () => {
      if (!person || mutation.isPending || sent) return;
      mutation.mutate({ id: person.id, reason: reason ?? NO_REASON, note: note.trim(), block: alsoBlock });
    },
    sent: sentCopy
      ? { title: sentCopy.title, body: sentCopy.body, blocked: sentCopy.blocked, doneLabel: sentCopy.done }
      : null,
    done,
    close: () => (sent ? done() : options.onClose()),
  };
}

export type BlockModel = {
  title: string;
  body: string;
  confirmLabel: string;
  cancelLabel: string;
  confirm: () => void;
  pending: boolean;
  error: string | null;
};

export function useBlock(person: SafetyPerson | null, options: { onClose: () => void; onBlocked?: () => void }): BlockModel {
  const client = useQueryClient();
  const { say } = useToast();
  const copy = blockCopy(person?.firstName ?? '');
  const mutation = useMutation({
    mutationFn: (id: string) => api.blockUser(id).then(() => id),
    onSuccess: (id) => {
      haptics.warning();
      options.onClose();
      options.onBlocked?.();
      // The person is gone from the screen: the ear has nothing else to go by.
      if (person) say(`Blocked ${person.firstName}.`);
      // After the way out, so the screen underneath does not change while it leaves.
      forgetBlocked(client, id);
    },
  });
  return {
    title: copy.title,
    body: copy.body,
    confirmLabel: copy.confirm,
    cancelLabel: copy.cancel,
    pending: mutation.isPending,
    error: mutation.error ? errorText(mutation.error, 'block') : null,
    confirm: () => {
      if (person && !mutation.isPending) mutation.mutate(person.id);
    },
  };
}

export type RemoveModel = {
  title: string;
  modes: { key: 'mine' | 'both'; label: string; sub: string; selected: boolean; select: () => void }[];
  confirmLabel: string;
  cancelLabel: string;
  confirm: () => void;
  pending: boolean;
  error: string | null;
};

/** Remove from network (F20): remove_connection(contact, both). Nobody is told. */
export function useRemoveConnection(
  person: SafetyPerson | null,
  options: { onClose: () => void; onRemoved?: () => void },
): RemoveModel {
  const client = useQueryClient();
  const toast = useToast();
  const copy = removeCopy(person?.firstName ?? '');
  // "Only from my network" is selected first (F20).
  const [both, setBoth] = useState(false);
  const mutation = useMutation({
    mutationFn: (input: { id: string; both: boolean; done: string }) =>
      api.removeConnection(input.id, input.both).then(() => input),
    onSuccess: (input) => {
      haptics.warning();
      options.onClose();
      options.onRemoved?.();
      forgetRemoved(client, input.id);
      toast.show(input.done);
    },
  });
  return {
    title: copy.title,
    modes: copy.modes.map((mode) => ({
      key: mode.both ? 'both' : 'mine',
      label: mode.label,
      sub: mode.sub,
      selected: mode.both === both,
      select: () => setBoth(mode.both),
    })),
    confirmLabel: copy.confirm,
    cancelLabel: copy.cancel,
    pending: mutation.isPending,
    error: mutation.error ? errorText(mutation.error, 'person') : null,
    confirm: () => {
      if (person && !mutation.isPending) mutation.mutate({ id: person.id, both, done: copy.done });
    },
  };
}

/** get_blocked(), shared by the row in Settings and the Blocked screen. */
function useBlockedQuery() {
  const { status: session } = useSession();
  return useQuery({
    queryKey: queryKeys.blocked,
    queryFn: () => api.getBlocked(),
    enabled: session === 'ready',
    // Asked for each time it shows: the cache is saved a moment after a change, so an app closed
    // right after a block starts with the list from before it.
    staleTime: 0,
  });
}

/** The count next to "Blocked people" in Settings (F7): "2"; null at 0. */
export function useBlockedCount(): string | null {
  return blockedCount(useBlockedQuery().data);
}

export type BlockedScreenModel = {
  title: string;
  backLabel: string;
  back: () => void;
  body: string;
  status: 'loading' | 'ready' | 'error';
  rows: (BlockedRowVM & { unblock: () => void; pending: boolean })[];
  /** "Nobody blocked", once loaded with no rows; else null. */
  empty: { title: string; body: string } | null;
  /** A failed unblock (the row stays), or the failed load. */
  error: string | null;
  retry: () => void;
};

export function useBlockedScreen(): BlockedScreenModel {
  const client = useQueryClient();
  const toast = useToast();
  const blocked = useBlockedQuery();
  const unblock = useMutation({
    mutationFn: (id: string) => api.unblockUser(id).then(() => id),
    onSuccess: (id) => {
      // The row goes at once (no confirm: an unblock can be undone by blocking again).
      client.setQueryData<BlockedPerson[]>(queryKeys.blocked, (list) => list?.filter((p) => p.id !== id));
      toast.show(blockedCopy.unblocked);
      refreshAfterBlock(client, id);
    },
  });
  const rows = blocked.data ?? [];
  const status: BlockedScreenModel['status'] = blocked.data ? 'ready' : blocked.isError ? 'error' : 'loading';
  return {
    title: blockedCopy.title,
    backLabel: blockedCopy.back,
    back: () => nav.back(routes.settings),
    body: blockedCopy.body,
    status,
    rows: rows.map((p) => ({
      ...blockedRow(p),
      pending: unblock.isPending && unblock.variables === p.id,
      unblock: () => {
        if (!unblock.isPending) unblock.mutate(p.id);
      },
    })),
    empty: status === 'ready' && rows.length === 0 ? { title: blockedCopy.emptyTitle, body: blockedCopy.emptyBody } : null,
    error: unblock.error ? errorText(unblock.error, 'block') : blocked.isError ? errorText(blocked.error, 'load') : null,
    retry: () => void blocked.refetch(),
  };
}
