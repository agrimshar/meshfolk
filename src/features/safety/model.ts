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

/** The four reasons, in the frame's order; the first is selected by default (ChoiceRow contract). */
export const REPORT_REASONS: readonly { key: ReportReason; label: string }[] = [
  { key: 'spam', label: 'Spam or a scam' },
  { key: 'harassment', label: 'Harassment or threats' },
  { key: 'impersonation', label: 'Pretending to be someone else' },
  { key: 'other', label: 'Something else' },
];

export function reportCopy(name: string) {
  return {
    title: `Report ${name}`,
    body: `${name} isn't told who reported. The meshfolk team reads every report.`,
    noteLabel: 'Anything else we should know (optional)',
    alsoBlock: `Also block ${name}`,
    send: 'Send report',
    close: 'Close',
  } as const;
}

export function blockCopy(name: string) {
  return {
    title: `Block ${name}?`,
    body: `${name} leaves your network, can't message you or ask you for introductions, and won't see you in search. ${name} isn't told. You can unblock from Your profile.`,
    confirm: 'Block',
    cancel: 'Cancel',
  } as const;
}

/** The Report popup after report_user succeeded (F6). `alsoBlocked` adds the second line. */
export function reportSentCopy(name: string, alsoBlocked: boolean) {
  return {
    title: 'Report sent',
    body: `Thanks. Only the meshfolk team sees it. ${name} isn't told.`,
    blocked: alsoBlocked ? `You've also blocked ${name}.` : null,
    done: 'Done',
  } as const;
}

/** F6: the report failed and a new try can work. The button then reads "Try again". */
export const REPORT_FAILED_LINE = "Couldn't send the report. Try again.";
export const REPORT_RETRY_LABEL = 'Try again';

/**
 * The line under a failed report (F6). The report step: "Couldn't send the report. Try
 * again." (handoff), except where errors.ts has a line that says why and what to do: network
 * ("You're offline. Try again when you're back."), rate_limited ("You've sent a lot of
 * reports this hour. Try again later.") and invalid_input ("Keep the note under 500
 * characters."). The block step (the
 * report is stored, the block failed): "Report sent. " and the block's line.
 */
export function reportFailureLine(step: 'report' | 'block', code: ApiErrorCode, line: string): string {
  if (step === 'block') return reportErrorLine('block', line);
  return code === 'network' || code === 'rate_limited' || code === 'invalid_input' ? line : REPORT_FAILED_LINE;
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

/** The Blocked screen (F7), from the "Blocked" row on Your profile. */
export const blockedCopy = {
  title: 'Blocked',
  back: 'Back',
  body: "They can't find, message or ask you. They aren't told.",
  empty: 'Nobody blocked.',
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

/** The "Blocked" row on Your profile: the count as "2"; null (no row) at 0 or before the list loads. */
export function blockedCount(list: readonly unknown[] | undefined): string | null {
  return list && list.length > 0 ? String(list.length) : null;
}

/**
 * "Send report" with or without "Also block": what this press still has to do. One open
 * Report popup stores at most one report, however many times the person presses again after
 * a failure: once the report is stored, a retry only blocks (if "Also block" is still on).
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
