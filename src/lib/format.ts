// Display formatting shared by every feature: relative times, dates, counts and name lists,
// exactly as the frames write them. Pure functions only (no React, no react-native), so they
// run in unit tests. Every function that depends on "now" takes it as the last argument.
//
// Dates use the device's local time zone. Month names are written out here (not Intl) so the
// words are the same on every platform and match the frames ("Nov 20", "November").

export type DateInput = string | number | Date;

export const MINUTE = 60 * 1000;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function toDate(value: DateInput): Date {
  return value instanceof Date ? value : new Date(value);
}

/** Midnight (local) of the day `d` falls on, as a timestamp. */
function startOfDay(d: Date): number {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Whole calendar days from `then` to `now` (local). 0 = same day, 1 = yesterday. */
export function calendarDaysAgo(then: DateInput, now: DateInput = new Date()): number {
  const a = startOfDay(toDate(then));
  const b = startOfDay(toDate(now));
  // Round, not floor: a daylight saving change makes one day 23 or 25 hours long.
  return Math.round((b - a) / DAY);
}

/** "Nov 20"; "Nov 20, 2025" when it is not this year. */
export function shortDate(value: DateInput, now: DateInput = new Date()): string {
  const d = toDate(value);
  const month = MONTHS[d.getMonth()].slice(0, 3);
  const base = `${month} ${d.getDate()}`;
  return d.getFullYear() === toDate(now).getFullYear() ? base : `${base}, ${d.getFullYear()}`;
}

/**
 * Section label in Past requests (fixes F27): the month we are in has no year ("December"),
 * every other month has its year ("November 2026", "December 2025").
 */
export function monthLabel(value: DateInput, now: DateInput = new Date()): string {
  const d = toDate(value);
  const n = toDate(now);
  const month = MONTHS[d.getMonth()];
  return d.getFullYear() === n.getFullYear() && d.getMonth() === n.getMonth() ? month : `${month} ${d.getFullYear()}`;
}

/** A stable key for grouping by month: "2026-11". */
export function monthKey(value: DateInput): string {
  const d = toDate(value);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

/** 12-hour local clock time with no AM or PM: "9:41", "12:05" (fixes F24, F25). */
export function clock12(value: DateInput): string {
  const d = toDate(value);
  return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** clock12 for a screen reader: "9:41 AM", "12:05 PM". */
export function clockSpoken(value: DateInput): string {
  const d = toDate(value);
  return `${clock12(d)} ${d.getHours() < 12 ? 'AM' : 'PM'}`;
}

/**
 * The small time caption at the right of a request row (fixes F25, F27):
 *   today (or later: a clock ahead of the server)   "9:41"
 *   the 6 days before today                         "Tue"
 *   older                                           "Nov 28" ("Nov 28, 2025" in another year)
 * "This week" is the 6 days before today, not the calendar week: a weekday name then never
 * means two dates, and yesterday never jumps to a date because a new week began.
 */
export function listTime(value: DateInput, now: DateInput = new Date()): string {
  const days = calendarDaysAgo(value, now);
  if (days <= 0) return clock12(value);
  if (days < 7) return WEEKDAYS[toDate(value).getDay()].slice(0, 3);
  return shortDate(value, now);
}

/** listTime for a screen reader: "9:41 AM", "Tuesday", "Nov 28". */
export function listTimeSpoken(value: DateInput, now: DateInput = new Date()): string {
  const days = calendarDaysAgo(value, now);
  if (days <= 0) return clockSpoken(value);
  if (days < 7) return WEEKDAYS[toDate(value).getDay()];
  return shortDate(value, now);
}

/** A time that is coming, for a screen reader: "9:40 PM today", "9:40 AM tomorrow", "9:40 AM Nov 28". */
export function laterSpoken(value: DateInput, now: DateInput = new Date()): string {
  const days = calendarDaysAgo(value, now);
  const day = days >= 0 ? 'today' : days === -1 ? 'tomorrow' : shortDate(value, now);
  return `${clockSpoken(value)} ${day}`;
}

/**
 * A day that is coming, inside a sentence ("Answer by Thursday", "Closes Sunday"): "today",
 * "tomorrow", the weekday for the 5 days after that, "next Thursday" for the same weekday a week
 * from now, then "Nov 28". A time that has passed reads "today".
 */
export function dayAhead(value: DateInput, now: DateInput = new Date()): string {
  const days = -calendarDaysAgo(value, now);
  if (days <= 0) return 'today';
  if (days === 1) return 'tomorrow';
  const weekday = WEEKDAYS[toDate(value).getDay()];
  if (days < 7) return weekday;
  return days === 7 ? `next ${weekday}` : shortDate(value, now);
}

/** 24-hour local clock time: "12:41", "09:05" (read receipts). */
export function clockTime(value: DateInput): string {
  const d = toDate(value);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/**
 * How long ago, to the minute, for things that just happened (a request that needs an
 * answer: "2 min ago", "1 hour ago", "Yesterday"; frames 24, 30).
 *   under 1 minute (or in the future)  "Just now"
 *   under 1 hour                       "1 min ago", "2 min ago"
 *   earlier today                      "1 hour ago", "5 hours ago"
 *   yesterday                          "Yesterday"
 *   2 to 6 days                        "2 days ago"
 *   7 to 13 days                       "Last week"
 *   older                              "Nov 20" ("Nov 20, 2025" in another year)
 */
export function relativeTime(value: DateInput, now: DateInput = new Date()): string {
  const then = toDate(value);
  const current = toDate(now);
  const diff = current.getTime() - then.getTime();
  if (diff < MINUTE) return 'Just now';
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} min ago`;
  const days = calendarDaysAgo(then, current);
  if (days <= 0) {
    const hours = Math.floor(diff / HOUR);
    return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  }
  return dayWords(days, then, current);
}

/**
 * How long ago, to the day, for a request's topic line ("Fundraising. Today"; frames 21,
 * 28, 30): "Just now" for the first minute, then "Today", "Yesterday", "2 days ago",
 * "Last week", "Nov 20".
 */
export function relativeDay(value: DateInput, now: DateInput = new Date()): string {
  const then = toDate(value);
  const current = toDate(now);
  if (current.getTime() - then.getTime() < MINUTE) return 'Just now';
  const days = calendarDaysAgo(then, current);
  if (days <= 0) return 'Today';
  return dayWords(days, then, current);
}

function dayWords(days: number, then: Date, now: Date): string {
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days} days ago`;
  if (days < 14) return 'Last week';
  return shortDate(then, now);
}

/**
 * When we met, on a profile and a first chat: "Met in person, just now" (first 10 minutes,
 * frame 18), "Met in person, today", "Met in person, Nov 12" (frame 11).
 */
export function metInPersonLine(value: DateInput, now: DateInput = new Date()): string {
  const then = toDate(value);
  const current = toDate(now);
  if (current.getTime() - then.getTime() < 10 * MINUTE) return 'Met in person, just now';
  if (calendarDaysAgo(then, current) <= 0) return 'Met in person, today';
  return `Met in person, ${shortDate(then, current)}`;
}

/** "Sam", "Priya and Sam", "Agrim, Priya and Sam". */
export function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

/** "Sam's", "Agrim's" (frames: "Sam's note", "View Agrim's profile"). */
export function possessive(name: string): string {
  return `${name}'s`;
}

/** "1 person", "2 people". */
export function countPeople(count: number): string {
  return count === 1 ? '1 person' : `${count} people`;
}

/** Search row subtitle: "1 person can help", "2 people can help" (frames 10, 19). */
export function peopleCanHelp(count: number): string {
  return `${countPeople(count)} can help`;
}

/** The hint counter under a field: "68 / 120". */
export function charCount(length: number, max: number): string {
  return `${length} / ${max}`;
}

/** Trim, and collapse runs of white space to one space. */
export function tidy(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}
