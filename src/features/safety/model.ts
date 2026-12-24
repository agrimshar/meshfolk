// Pure copy and view models for the profile menu (38), Report (39), Block (40), Remove from
// network (fixes F20) and the Blocked screen (F7). Word for word from the frames and the fixes
// handoff, with the person's first name in place of "Sam"; lines marked "decided" are not
// drawn and not in the handoff.
import type { ApiErrorCode, ReportReason } from '@/lib/api.types';

/** Report note: at most 500 characters (reports.note). */
export const MAX_REPORT_NOTE = 500;

/**
 * The menu behind "More" on a Connection profile (38), and the person items of the direct chat
 * menu (F14). F20 puts "Remove from network" first, in the normal text colour.
 */
export function profileMenuCopy(name: string) {
  return {
    title: name,
    remove: { label: 'Remove from network', sub: 'Quietly, without blocking.' },
    report: { label: `Report ${name}`, sub: 'Only the meshfolk team sees a report.' },
    block: { label: `Block ${name}`, sub: `${name} leaves your network and can't reach you.` },
    cancel: 'Cancel',
  } as const;
}

/** Under a reason that can mean someone is in danger, once it is picked. We are no emergency service. */
const DANGER = 'If someone is in danger now, call your local emergency number first.';

/**
 * The reasons, the frame's first and last ones in their places. None is picked for the person: a
 * wrong one would mislead the team. Reporting takes four taps (the handoff's budget), so a report
 * without a reason goes too, as NO_REASON.
 */
export const REPORT_REASONS: readonly { key: ReportReason; label: string; sub?: string }[] = [
  { key: 'spam', label: 'Spam or a scam' },
  { key: 'harassment', label: 'Harassment or bullying' },
  { key: 'threats', label: 'Threats or violence', sub: DANGER },
  { key: 'sexual_content', label: 'Unwanted sexual content' },
  { key: 'child_safety', label: 'Harm to a child', sub: DANGER },
  { key: 'impersonation', label: 'Pretending to be someone else' },
  { key: 'other', label: 'Something else' },
];

export const NO_REASON: ReportReason = 'other';

/** `message`: the report is about one message; the team gets a copy of it. */
export function reportCopy(name: string, message = false) {
  return {
    title: message ? 'Report this message' : `Report ${name}`,
    body: message
      ? `The meshfolk team gets a copy of it. ${name} isn't told.`
      : `The meshfolk team reads every report. ${name} isn't told.`,
    quote: `${name} wrote`,
    question: 'What is wrong?',
    noteLabel: 'Anything else we should know (optional)',
    alsoBlock: `Block ${name} as well`,
    send: 'Send report',
  } as const;
}

export function blockCopy(name: string) {
  return {
    title: `Block ${name}?`,
    body: `${name} leaves your network, can't message you or ask you for introductions, and won't see you in search. ${name} isn't told. You can unblock in Settings.`,
    confirm: 'Block',
    cancel: 'Cancel',
  } as const;
}

/** After the report was stored (F6): what happens with it now. `alsoBlocked` adds the second line. */
export function reportSentCopy(name: string, alsoBlocked: boolean) {
  return {
    title: 'Report sent',
    body: `Thanks. Someone on the team reads it, and can suspend an account that breaks the rules. ${name} isn't told.`,
    blocked: alsoBlocked ? `You've also blocked ${name}.` : null,
    done: 'Done',
  } as const;
}

/** F6: the report failed and a new try can work. The button then reads "Try again". */
export const REPORT_FAILED_LINE = "Couldn't send the report. Try again.";
export const REPORT_RETRY_LABEL = 'Try again';

/**
 * The line under a failed report (F6). The report step: "Couldn't send the report. Try again."
 * (handoff) when the server failed, else the line of errors.ts, which says why and what to do:
 * offline, too many reports this hour, a note that is too long, or that it cannot be reported any
 * more (the message or the person is gone). The block step (the report is stored, the block
 * failed): "Report sent. " and the block's line.
 */
export function reportFailureLine(step: 'report' | 'block', code: ApiErrorCode, line: string): string {
  if (step === 'block') return reportErrorLine('block', line);
  return code === 'unknown' ? REPORT_FAILED_LINE : line;
}

/** "Try again" on the button only where the same press can work. */
export function canRetryReport(code: ApiErrorCode): boolean {
  return code === 'unknown' || code === 'network';
}

/** Remove from network (F20). The popup is the confirm: two radio rows, the first selected. */
export function removeCopy(name: string) {
  return {
    title: `Remove ${name}?`,
    modes: [
      {
        both: false,
        label: 'Only from my network',
        sub: `You stop seeing ${name}. ${name} still sees you and can message you.`,
      },
      {
        both: true,
        label: 'For both of us',
        sub: `You leave each other's networks. ${name} isn't told, but you'll be gone from theirs. Scan in person to reconnect.`,
      },
    ],
    confirm: 'Remove',
    cancel: 'Cancel',
    /** The toast after a removal. */
    done: `Removed ${name}.`,
  } as const;
}

/** The Blocked screen (F7), from "Blocked people" in Settings. */
export const blockedCopy = {
  title: 'Blocked people',
  back: 'Back to Settings',
  body: "They can't find, message or ask you. They aren't told.",
  emptyTitle: 'Nobody blocked',
  emptyBody: 'You can block someone from the menu on their page.',
  unblock: 'Unblock',
  /** The toast after an unblock. */
  unblocked: 'Unblocked. Scan in person to connect again.',
} as const;

/** One row on the Blocked screen: avatar, first name, an outlined "Unblock" pill ("Unblock Sam"). */
export type BlockedRowVM = {
  id: string;
  firstName: string;
  face: number;
  unblockLabel: string;
  accessibilityLabel: string;
};

export function blockedRow(p: { id: string; first_name: string; avatar: number }): BlockedRowVM {
  return {
    id: p.id,
    firstName: p.first_name,
    face: p.avatar,
    unblockLabel: blockedCopy.unblock,
    accessibilityLabel: `${blockedCopy.unblock} ${p.first_name}`,
  };
}

/** "Blocked people" in Settings: the count as "2"; null at 0 and before the list loads. */
export function blockedCount(list: readonly unknown[] | undefined): string | null {
  return list && list.length > 0 ? String(list.length) : null;
}

/**
 * "Send report" with or without "Block Sam as well": what this press still has to do. One open
 * Report popup stores at most one report, however many times the person presses again after
 * a failure: once the report is stored, a retry only blocks (if the tick is still on).
 */
export function reportSteps(input: { reported: boolean; alsoBlock: boolean }): { report: boolean; block: boolean } {
  return { report: !input.reported, block: input.alsoBlock };
}

/**
 * The Report popup's line after a failure. The report failed: the report's own line. The
 * report is stored and only the block failed: say the report went through, then the block's
 * line (for rate_limited: "Too many blocks today. Try again later."). Nothing here says
 * anything about the other person.
 */
export function reportErrorLine(step: 'report' | 'block', line: string): string {
  return step === 'block' ? `Report sent. ${line}` : line;
}

// ── After a block: the person leaves every cached list at once ─────────────────────────────
// The refetch that follows a block can fail (offline) and a query keeps its old data, and an
// inactive query is not refetched at all but is persisted. So the lists are filtered in the
// cache straight away; the refetch then confirms them.

/** The network list (bloom, All people): without the blocked person. */
export function networkWithout<T extends { id: string }>(list: readonly T[] | undefined, personId: string): T[] | undefined {
  return list?.filter((c) => c.id !== personId);
}

/** A search result: without them as a direct row or as the mutual of a "through" row. */
export function searchWithout<T extends { direct: { id: string }[]; through: { mutual: { id: string } }[] }>(
  result: T | undefined,
  personId: string,
): T | undefined {
  if (!result) return result;
  return {
    ...result,
    direct: result.direct.filter((d) => d.id !== personId),
    through: result.through.filter((t) => t.mutual.id !== personId),
  };
}

/** Direct chats with the blocked person go (the handoff removes shared direct chats); group chats stay. */
export function directChatsWith(
  list: readonly { id: string; kind: string; members: readonly { id: string }[] }[] | undefined,
  personId: string,
): string[] {
  return (list ?? []).filter((c) => c.kind === 'direct' && c.members.some((m) => m.id === personId)).map((c) => c.id);
}
