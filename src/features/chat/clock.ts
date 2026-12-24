// The times of a chat, on the clock the device shows: "9:41 PM" where it counts to twelve, "21:41"
// where it counts to 24. The words around them are English everywhere (src/lib/format.ts).
import { timeLabel } from '@/components/calendar';
import { calendarDaysAgo, clockTime, listTime, listTimeSpoken, type DateInput } from '@/lib/format';

/** Asked again after a while: the person can change the clock while the app is open. */
const ASK_AGAIN_MS = 60_000;
let known: { hour12: boolean; at: number } | null = null;

/** Does this device count to twelve? */
export function deviceHour12(): boolean {
  if (known && Date.now() - known.at < ASK_AGAIN_MS) return known.hour12;
  let hour12 = true;
  try {
    // No locale: naming one would lose the person's own choice of clock.
    const parts = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).formatToParts(new Date());
    hour12 = parts.some((part) => part.type === 'dayPeriod');
  } catch {
    // An engine without it.
  }
  known = { hour12, at: Date.now() };
  return hour12;
}

/** "9:41 PM", or "21:41". */
export function clockLabel(value: DateInput, hour12: boolean = deviceHour12()): string {
  return timeLabel(clockTime(value), { hour12 });
}

/** At the end of a row in the Chats list: the time today, "Tue" this week, then "Nov 28". */
export function chatTime(value: DateInput, now: DateInput = new Date(), hour12?: boolean): string {
  return calendarDaysAgo(value, now) <= 0 ? clockLabel(value, hour12) : listTime(value, now);
}

/** chatTime for a screen reader: "9:41 PM", "Tuesday", "Nov 28". */
export function chatTimeSpoken(value: DateInput, now: DateInput = new Date(), hour12?: boolean): string {
  return calendarDaysAgo(value, now) <= 0 ? clockLabel(value, hour12) : listTimeSpoken(value, now);
}
