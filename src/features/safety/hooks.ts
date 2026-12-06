// Report, block and unblock. The popups live with the screen that opens them (Connection
// profile, group chat); these hooks hold their state and do the work.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useReport(person, { onClose, onBlocked? })   Report popup (39), from the profile menu (38)
//   and the group chat menu (41, 42). { title, body, reasons ({ key, label, selected,
//   select() }[]: one ChoiceRow each, first={index 0}), noteLabel, note, setNote,
//   alsoBlockLabel, alsoBlock, toggleAlsoBlock() (CheckRow), sendLabel, canSend, sending,
//   error, send(), closeLabel }. send() reports, blocks when "Also block" is on, closes
//   the popup, then calls onBlocked() if it blocked. One open popup stores at most one
//   report: after a failed block, "Send report" again only blocks, and the error line
//   starts "Report sent." (a block over the daily limit: "Too many blocks today. Try again
//   later.", the same line as the Block confirm).
// useBlock(person, { onClose, onBlocked? })    Block confirm (40). { title, body,
//   confirmLabel, cancelLabel, confirm(), pending, error } for <ConfirmPopup>.
//   A block (here or "Also block") drops the person's cached profile, also from storage,
//   and takes them out of every cached list (forgetBlocked): /person/<id> then shows
//   "This person isn't in your network." with no extra work in the screen.
// useBlockedList()                             The blocked list on Your profile (14). { rows
//   (BlockedRowVM & { unblock(), pending })[], label 'Blocked', status, error }. Show the
//   section only when rows is not empty.
// profileMenuCopy(name)                        The profile menu's words (38): see model.ts.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';

import { useSession } from '@/features/auth/session';
import type { ChatListItem, NetworkContact, ReportReason, SearchResult, VouchCandidate } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorText } from '@/lib/errors';
import { queryKeys } from '@/lib/queryKeys';

import { blockedRow, profileCopy, type BlockedRowVM } from '../profile/model';

import {
  MAX_REPORT_NOTE,
  REPORT_REASONS,
  blockCopy,
  directChatsWith,
  networkWithout,
  reportCopy,
  reportErrorLine,
  reportSteps,
  searchWithout,
} from './model';

export { profileMenuCopy } from './model';

export type SafetyPerson = { id: string; firstName: string };

/**
 * After a block (or unblock) every list that could show that person is stale. Their profile
 * is removed, not invalidated: a refetch that fails (blocked: not_allowed; offline) keeps the
 * old data, and the page would still draw it. Removing it also drops it from the persisted
 * cache, so a reload cannot bring it back.
 */
export function refreshAfterBlock(client: QueryClient, personId: string) {
  client.removeQueries({ queryKey: queryKeys.profile(personId), exact: true });
  for (const queryKey of [
    queryKeys.network,
    queryKeys.searchAll,
    queryKeys.inbox,
    queryKeys.pastRequests,
    queryKeys.chats,
    queryKeys.blocked,
    ['vouch-candidates'],
    ['conversation'],
  ]) {
    void client.invalidateQueries({ queryKey });
  }
}

/**
 * After a block: take the person out of every cached list at once (network and All people,
 * search results, vouch candidates, AI drafts to them, my direct chat with them), then
 * refresh. Nothing on screen or in storage shows them while the refetch runs or if it fails.
 */
export function forgetBlocked(client: QueryClient, personId: string) {
  client.setQueryData<NetworkContact[]>(queryKeys.network, (list) => networkWithout(list, personId));
  client.setQueriesData<SearchResult>({ queryKey: queryKeys.searchAll }, (r) => searchWithout(r, personId));
  client.setQueriesData<VouchCandidate[]>({ queryKey: ['vouch-candidates'] }, (list) => networkWithout(list, personId));
  client.removeQueries({ queryKey: ['draft', 'intro', personId] });
  const chats = client.getQueryData<ChatListItem[]>(queryKeys.chats);
  const gone = directChatsWith(chats, personId);
  if (gone.length > 0) {
    client.setQueryData<ChatListItem[]>(queryKeys.chats, (list) => list?.filter((c) => !gone.includes(c.id)));
    for (const id of gone) {
      client.removeQueries({ queryKey: queryKeys.conversation(id), exact: true });
      client.removeQueries({ queryKey: queryKeys.messages(id), exact: true });
    }
  }
  refreshAfterBlock(client, personId);
}

/** The report is stored and the block after it failed (`cause` is the block's error). */
class BlockStepError extends Error {
  constructor(readonly cause: unknown) {
    super('block failed after the report');
  }
}

export type ReportModel = {
  title: string;
  body: string;
  reasons: { key: ReportReason; label: string; selected: boolean; select: () => void }[];
  noteLabel: string;
  note: string;
  setNote: (text: string) => void;
  alsoBlockLabel: string;
  alsoBlock: boolean;
  toggleAlsoBlock: () => void;
  sendLabel: string;
  canSend: boolean;
  sending: boolean;
  error: string | null;
  send: () => void;
  closeLabel: string;
};

export function useReport(
  person: SafetyPerson | null,
  options: { onClose: () => void; onBlocked?: () => void },
): ReportModel {
  const client = useQueryClient();
  const name = person?.firstName ?? '';
  const copy = reportCopy(name);
  const [reason, setReason] = useState<ReportReason>(REPORT_REASONS[0]!.key);
  const [note, setNote] = useState('');
  // "Also block Sam" starts ticked (frame 39).
  const [alsoBlock, setAlsoBlock] = useState(true);
  // This popup's report is stored: a retry after a failed block only blocks (reportSteps).
  const reported = useRef<string | null>(null);

  const mutation = useMutation({
    mutationFn: async (input: { id: string; reason: ReportReason; note: string; block: boolean }) => {
      const steps = reportSteps({ reported: reported.current === input.id, alsoBlock: input.block });
      if (steps.report) {
        await api.reportUser({ user_id: input.id, reason: input.reason, note: input.note || undefined });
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
      if (input.block) forgetBlocked(client, input.id);
      options.onClose();
      if (input.block) options.onBlocked?.();
    },
  });

  return {
    title: copy.title,
    body: copy.body,
    reasons: REPORT_REASONS.map((r) => ({
      key: r.key,
      label: r.label,
      selected: r.key === reason,
      select: () => setReason(r.key),
    })),
    noteLabel: copy.noteLabel,
    note,
    setNote: (text) => setNote(text.slice(0, MAX_REPORT_NOTE)),
    alsoBlockLabel: copy.alsoBlock,
    alsoBlock,
    toggleAlsoBlock: () => setAlsoBlock((v) => !v),
    sendLabel: copy.send,
    canSend: Boolean(person) && !mutation.isPending,
    sending: mutation.isPending,
    error: mutation.error
      ? mutation.error instanceof BlockStepError
        ? reportErrorLine('block', errorText(mutation.error.cause, 'block'))
        : reportErrorLine('report', errorText(mutation.error, 'report'))
      : null,
    send: () => {
      if (!person || mutation.isPending) return;
      mutation.mutate({ id: person.id, reason, note: note.trim(), block: alsoBlock });
    },
    closeLabel: copy.close,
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
  const copy = blockCopy(person?.firstName ?? '');
  const mutation = useMutation({
    mutationFn: (id: string) => api.blockUser(id).then(() => id),
    onSuccess: (id) => {
      forgetBlocked(client, id);
      options.onClose();
      options.onBlocked?.();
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

export type BlockedListModel = {
  label: string;
  status: 'loading' | 'ready' | 'error';
  rows: (BlockedRowVM & { unblock: () => void; pending: boolean })[];
  error: string | null;
};

export function useBlockedList(): BlockedListModel {
  const { status: session } = useSession();
  const client = useQueryClient();
  const blocked = useQuery({
    queryKey: queryKeys.blocked,
    queryFn: () => api.getBlocked(),
    enabled: session === 'ready',
  });
  const unblock = useMutation({
    mutationFn: (id: string) => api.unblockUser(id).then(() => id),
    onSuccess: (id) => refreshAfterBlock(client, id),
  });
  return {
    label: profileCopy.blockedLabel,
    status: blocked.data ? 'ready' : blocked.isError ? 'error' : 'loading',
    rows: (blocked.data ?? []).map((p) => ({
      ...blockedRow(p),
      pending: unblock.isPending && unblock.variables === p.id,
      unblock: () => {
        if (!unblock.isPending) unblock.mutate(p.id);
      },
    })),
    error: unblock.error ? errorText(unblock.error, 'block') : blocked.isError ? errorText(blocked.error, 'load') : null,
  };
}
