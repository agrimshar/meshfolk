// The one clock of an ask, in words: until when I can answer, and when it closes.
import { clockLabel } from '@/lib/clock';
import { calendarDaysAgo, dayAhead, listTimeSpoken } from '@/lib/format';

/** "Answer by Thursday". On the last day the hour counts: "Answer by 9:40 PM today", on the clock of the phone. */
export function answerByLine(answerBy: string, now: Date): string {
  return calendarDaysAgo(answerBy, now) >= 0 ? `Answer by ${clockLabel(answerBy)} today` : `Answer by ${dayAhead(answerBy, now)}`;
}

/** "by Thursday", "by tomorrow"; on the last day "before 9:40 PM". */
export function answerBefore(answerBy: string, now: Date): string {
  return calendarDaysAgo(answerBy, now) >= 0 ? `before ${clockLabel(answerBy)}` : `by ${dayAhead(answerBy, now)}`;
}

/** "Closes Sunday.", and on the last day "Closes today at 9:40 PM." */
export function closesLine(closesAt: string, now: Date): string {
  return calendarDaysAgo(closesAt, now) >= 0 ? `Closes today at ${clockLabel(closesAt)}.` : `Closes ${dayAhead(closesAt, now)}.`;
}

/** The day it closes, after "closes": "on Sunday", "tomorrow", "next Thursday", "on Jan 2". */
export function closesOn(closesAt: string, now: Date): string {
  const day = dayAhead(closesAt, now);
  return day === 'today' || day === 'tomorrow' || day.startsWith('next ') ? day : `on ${day}`;
}

/** A day that is over, after "Asked": "today", "Tuesday", "Nov 20" (its parts stay on one line). */
export function dayBefore(at: string, now: Date): string {
  return calendarDaysAgo(at, now) <= 0 ? 'today' : listTimeSpoken(at, now).replaceAll(' ', '\u00a0');
}

/** The next moment one of these passes, in ms, or null: the lists are read again then. */
export function nextDeadline(times: readonly (string | null)[], now: Date): number | null {
  const ahead = times.map((t) => (t ? Date.parse(t) : NaN)).filter((t) => t > now.getTime());
  return ahead.length > 0 ? Math.min(...ahead) : null;
}
