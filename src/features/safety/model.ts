// Pure copy and view models for the profile menu (38), Report (39) and Block (40). Word for
// word from the frames, with the person's first name in place of "Sam".
import type { ReportReason } from '@/lib/api.types';

/** Report note: at most 500 characters (reports.note). */
export const MAX_REPORT_NOTE = 500;

/** The menu behind "More" on a Connection profile (38). */
export function profileMenuCopy(name: string) {
  return {
    title: name,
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
