// What the map says: who took a place on it just now, and whom I introduced. Pure: mapModel.test.ts.
import type { NetworkContact } from '@/lib/api.types';
import { calendarDaysAgo, HOUR, joinNames } from '@/lib/format';

/** Somebody I met longer ago than this simply stands on the map: no place is taken in front of me. */
const FRESH_MS = 24 * HOUR;

/** The people I met in person since then and have not seen come, the first one first. `now`: when the list was read. */
export function newcomers(contacts: readonly NetworkContact[], seen: readonly string[], now: number): NetworkContact[] {
  return contacts
    .filter((c) => c.kind === 'met' && !seen.includes(c.id) && now - Date.parse(c.connected_at) < FRESH_MS)
    .sort((a, b) => Date.parse(a.connected_at) - Date.parse(b.connected_at));
}

/** "Priya, met today", "Priya and Sam, met yesterday", "Priya, Sam and 2 others, met today". */
export function metLine(people: readonly Pick<NetworkContact, 'first_name' | 'connected_at'>[], now: Date): string {
  const names = people.map((p) => p.first_name);
  const who = names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} others` : joinNames(names);
  const days = new Set(people.map((p) => Math.max(0, calendarDaysAgo(p.connected_at, now))));
  const day = days.size > 1 ? 'just met' : days.has(0) ? 'met today' : 'met yesterday';
  return `${who}, ${day}`;
}

/** What a thread between two people says. */
export const introducedLine = (a: string, b: string) => `You introduced ${a} and ${b}`;
