// Past requests: everything that is over, by month. Pure.
import { joinNames, monthKey, monthLabel } from '@/lib/format';
import { routes } from '@/lib/routes';

import { askPreview, newestFirst, requestTime, sentences, shownStatus, type Req, type ShownStatus } from './model';
import { dayBefore } from './when';

export const pastCopy = {
  title: 'Past requests',
  caption: 'Everything here is over. Nothing needs an answer.',
  back: 'Back to Inbox',
  empty: { title: 'Nothing here yet', body: 'An ask moves here once it is over.' },
} as const;

/** One row (RequestRow): a face, who with whom, the ask, how it ended and when it was asked. */
export type PastRowVM = {
  id: string;
  face: number;
  title: string;
  ask: string;
  /** "Closed. Asked Nov 20", "You passed. Asked Tuesday". The day of the ask: never when or why it ended. */
  line: string;
  accessibilityLabel: string;
  /** After a yes, while I am in it: the chat. */
  href: string | null;
  /** My own ask: with no chat to open, the row opens the ask. */
  mine: boolean;
};

const statusWord: Record<ShownStatus, string> = { waiting: 'Waiting', accepted: 'Accepted', closed: 'Closed' };

/** "Priya: Accepted. Dev: Closed." Each person I introduced, in the order I picked them. */
export function targetsLine(targets: readonly { person: { first_name: string }; status: ShownStatus }[]): string {
  return targets.map((t) => `${t.person.first_name}: ${statusWord[t.status]}.`).join(' ');
}

/** Who with whom, and how it ended: my own answer where I gave one. */
function words(r: Req): { title: string; end: string } {
  const [asker, mutual] = [r.requester.first_name, r.mutual.first_name];
  const end = `${statusWord[shownStatus(r.status)]}.`;
  if (r.role === 'requester') {
    if (r.helped) return { title: `${mutual} can help`, end };
    const met = r.status === 'accepted' && r.target;
    return { title: met ? `${mutual} introduced you to ${met.first_name}` : `You asked ${mutual}`, end };
  }
  if (r.role === 'target') {
    return {
      title: `${mutual} introduced you to ${asker}`,
      end: r.status === 'accepted' ? 'You said yes.' : r.outcome === 'ignored' ? 'You said not now.' : end,
    };
  }
  if (r.helped) return { title: `You helped ${asker}`, end };
  if (r.outcome === 'vouched') {
    const people = r.targets ?? [];
    const names = joinNames(people.map((t) => t.person.first_name));
    const title = names ? `You introduced ${asker} to ${names}` : `You introduced ${asker}`;
    return { title, end: people.length > 1 ? targetsLine(people) : end };
  }
  return { title: `${asker} asked you`, end: r.outcome === 'passed' ? 'You passed.' : end };
}

export function pastRow(r: Req, now: Date): PastRowVM {
  const at = requestTime(r);
  const { title, end } = words(r);
  const ask = askPreview(r.message, r.mutual.first_name);
  const line = `${end} ${r.role === 'target' ? 'Introduced' : 'Asked'} ${dayBefore(at, now)}`;
  const friend = r.role === 'requester' && r.status === 'accepted' && r.target ? r.target : null;
  return {
    id: r.id,
    face: (friend ?? (r.role === 'mutual' ? r.requester : r.role === 'target' && r.status === 'accepted' ? r.requester : r.mutual)).avatar,
    title,
    ask,
    line,
    accessibilityLabel: sentences([title, ask, line]),
    href: r.status === 'accepted' && r.conversation_id ? routes.chat(r.conversation_id) : null,
    mine: r.role === 'requester',
  };
}

export type PastSection = { key: string; label: string; rows: PastRowVM[] };

/**
 * By month, newest first: the server's past requests, and what I answered that is over but still
 * in the Inbox window (`handled`), once each.
 */
export function pastSections(past: readonly Req[], handled: readonly Req[], now: Date): PastSection[] {
  const seen = new Set<string>();
  const all: Req[] = [];
  for (const r of [...past, ...handled]) {
    if (seen.has(r.id)) continue;
    seen.add(r.id);
    all.push(r);
  }
  const sections: PastSection[] = [];
  for (const r of newestFirst(all)) {
    const at = requestTime(r);
    const key = monthKey(at);
    let section = sections.find((s) => s.key === key);
    if (!section) {
      section = { key, label: monthLabel(at, now), rows: [] };
      sections.push(section);
    }
    section.rows.push(pastRow(r, now));
  }
  return sections;
}
