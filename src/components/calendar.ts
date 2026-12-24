// Rules of the date and time parts (MonthGrid, DateField, TimeField, DateDivider). Pure.
//
// A day is the string "2026-12-24" (`DayKey`), a time is "09:30" on the 24-hour clock: what
// the person means, with no time zone that could move it. Keys sort and compare as text.
//
// Words are English on every device, as everywhere in the app (src/lib/format.ts). What
// follows the region is the order of day and month, the first day of the week and the clock.
import { calendarDaysAgo, shortDate, type DateInput } from '@/lib/format';

export type DayKey = string;
export type TimeKey = string;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'] as const;
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

// ---------------------------------------------------------------------------------------
// Region

export type Region = {
  /** 0 Sunday, 1 Monday, 6 Saturday. */
  weekStart: number;
  /** "2:30 PM", or "14:30". */
  hour12: boolean;
  /** "24 December", or "December 24". */
  dayFirst: boolean;
};

// Where the week does not start on Monday (Unicode CLDR 46, weekData). Only for engines
// without Intl.Locale's week info: Hermes (iOS, Android) and Firefox.
const SUNDAY = 'AG AS BD BR BS BT BW BZ CA CO DM DO ET GT GU HK HN ID IL IN JM JP KE KH KR LA MH MM MO MT MX MZ NI NP PA PE PH PK PR PT PY SA SG SV TH TT TW UM US VE VI WS YE ZA ZW'.split(' ');
const SATURDAY = 'AF BH DJ DZ EG IQ IR JO KW LY OM QA SD SY'.split(' ');

function weekStartOf(locale: string): number {
  try {
    type WithWeek = Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    const parsed = new Intl.Locale(locale) as WithWeek;
    const firstDay = (parsed.getWeekInfo?.() ?? parsed.weekInfo)?.firstDay;
    if (firstDay) return firstDay % 7;
  } catch {
    // No Intl.Locale here, or a tag it does not know: the lists below.
  }
  // "en-US", "zh-Hans-CN", "en_US". Plain "en" is American English.
  const parts = locale.split(/[-_]/);
  const region = parts.slice(1).find((part) => /^[A-Z]{2}$/i.test(part))?.toUpperCase() ?? (parts[0] === 'en' ? 'US' : '');
  return SUNDAY.includes(region) ? 0 : SATURDAY.includes(region) ? 6 : 1;
}

/** What a locale such as "de-DE" says about dates and times. An unknown one reads as American English. */
export function regionOf(locale: string): Region {
  const parts = (options: Intl.DateTimeFormatOptions): string[] => {
    try {
      return new Intl.DateTimeFormat(locale, options).formatToParts(new Date(2026, 0, 2, 13, 5)).map((part) => part.type);
    } catch {
      return ['month', 'day', 'dayPeriod'];
    }
  };
  const date = parts({ day: 'numeric', month: 'long' });
  return {
    weekStart: weekStartOf(locale),
    hour12: parts({ hour: 'numeric', minute: '2-digit' }).includes('dayPeriod'),
    dayFirst: date.indexOf('day') < date.indexOf('month'),
  };
}

/** The locale of the phone or the browser. */
export function deviceLocale(): string {
  return new Intl.DateTimeFormat().resolvedOptions().locale;
}

// ---------------------------------------------------------------------------------------
// Days

const pad = (n: number) => String(n).padStart(2, '0');

/** The local calendar day of a moment. */
export function dayKey(date: Date): DayKey {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** Year, month (0 to 11), day and weekday (0 Sunday) of a key. */
export function dayParts(key: DayKey) {
  const [year, month, day] = key.split('-').map(Number);
  return { year, month: month - 1, day, weekday: new Date(Date.UTC(year, month - 1, day)).getUTCDay() };
}

/** Day `day` of a month; 0 and 32 run into the months beside it, as Date.UTC counts. */
function dayAt(year: number, month: number, day: number): DayKey {
  const d = new Date(Date.UTC(year, month, day));
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

export function addDays(key: DayKey, days: number): DayKey {
  const { year, month, day } = dayParts(key);
  return dayAt(year, month, day + days);
}

/** The same day `months` later, or that month's last day: January 31 and one month is February 28. */
export function addMonths(key: DayKey, months: number): DayKey {
  const { year, month, day } = dayParts(key);
  const last = dayParts(dayAt(year, month + months + 1, 0)).day;
  return dayAt(year, month + months, Math.min(day, last));
}

/** Is the day (or the time) inside `min` and `max`, both included? */
export function inRange(key: string, min?: string, max?: string): boolean {
  return (!min || key >= min) && (!max || key <= max);
}

export function clampKey(key: string, min?: string, max?: string): string {
  if (min && key < min) return min;
  if (max && key > max) return max;
  return key;
}

/** The weeks of the month `key` is in, seven places each; null where another month's day would be. */
export function monthWeeks(key: DayKey, weekStart: number): (DayKey | null)[][] {
  const { year, month } = dayParts(key);
  const first = dayAt(year, month, 1);
  const lead = (dayParts(first).weekday - weekStart + 7) % 7;
  const count = dayParts(dayAt(year, month + 1, 0)).day;
  return Array.from({ length: Math.ceil((lead + count) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, i) => {
      const day = week * 7 + i - lead + 1;
      return day >= 1 && day <= count ? dayAt(year, month, day) : null;
    }),
  );
}

/** The heads of the seven columns: "Mo", and "Monday" for a screen reader. */
export function weekdayHeads(weekStart: number): { short: string; long: string }[] {
  return Array.from({ length: 7 }, (_, i) => {
    const long = WEEKDAYS[(weekStart + i) % 7];
    return { short: long.slice(0, 2), long };
  });
}

/**
 * Where a key moves the day in a month grid, or null for a key the grid leaves alone: arrows by
 * day and week, Home and End to the ends of the week, Page Up and Page Down by month.
 */
export function movedDay(from: DayKey, key: string, weekStart: number): DayKey | null {
  const column = (dayParts(from).weekday - weekStart + 7) % 7;
  switch (key) {
    case 'ArrowLeft':
      return addDays(from, -1);
    case 'ArrowRight':
      return addDays(from, 1);
    case 'ArrowUp':
      return addDays(from, -7);
    case 'ArrowDown':
      return addDays(from, 7);
    case 'Home':
      return addDays(from, -column);
    case 'End':
      return addDays(from, 6 - column);
    case 'PageUp':
      return addMonths(from, -1);
    case 'PageDown':
      return addMonths(from, 1);
    default:
      return null;
  }
}

/** "December 2026" */
export function monthTitle(key: DayKey): string {
  const { year, month } = dayParts(key);
  return `${MONTHS[month]} ${year}`;
}

/** In a field: "Thu, Dec 24" or "Thu, 24 Dec"; with the year when it is not today's. */
export function dayShort(key: DayKey, region: Region, today: DayKey): string {
  const { year, month, day, weekday } = dayParts(key);
  const name = MONTHS[month].slice(0, 3);
  const date = region.dayFirst ? `${day} ${name}` : `${name} ${day}`;
  const text = `${WEEKDAYS[weekday].slice(0, 3)}, ${date}`;
  return year === dayParts(today).year ? text : `${text}${region.dayFirst ? '' : ','} ${year}`;
}

/** For a screen reader: "Thursday, December 24, 2026" or "Thursday, 24 December 2026". */
export function dayLong(key: DayKey, region: Region): string {
  const { year, month, day, weekday } = dayParts(key);
  return `${WEEKDAYS[weekday]}, ${region.dayFirst ? `${day} ${MONTHS[month]}` : `${MONTHS[month]} ${day},`} ${year}`;
}

// ---------------------------------------------------------------------------------------
// Times

const minutesOf = (time: TimeKey) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

/**
 * The times to choose from, every `step` minutes from midnight, inside `min` and `max`. `keep` (the
 * value now) is always among them, also when it is not on a step.
 */
export function timeChoices({ step = 30, min, max, keep }: { step?: number; min?: TimeKey; max?: TimeKey; keep?: TimeKey | null }): TimeKey[] {
  const all = Array.from({ length: Math.ceil((24 * 60) / step) }, (_, i) => `${pad(Math.floor((i * step) / 60))}:${pad((i * step) % 60)}`);
  const times = all.filter((time) => inRange(time, min, max));
  return keep && !times.includes(keep) ? [...times, keep].sort() : times;
}

/** The place in a list that a key moves to, or null for a key the list leaves alone. */
export function movedIndex(from: number, key: string, count: number): number | null {
  const to = { ArrowUp: from - 1, ArrowDown: from + 1, Home: 0, End: count - 1, PageUp: from - 6, PageDown: from + 6 }[key];
  return to === undefined ? null : Math.min(count - 1, Math.max(0, to));
}

/** "9:05 AM", or "09:05". */
export function timeLabel(time: TimeKey, region: Pick<Region, 'hour12'>): string {
  if (!region.hour12) return time;
  const minutes = minutesOf(time);
  const hour = Math.floor(minutes / 60);
  return `${hour % 12 || 12}:${pad(minutes % 60)} ${hour < 12 ? 'AM' : 'PM'}`;
}

// ---------------------------------------------------------------------------------------
// The days of a chat

/** What a DateDivider says: "Today", "Yesterday", "Tuesday" (the last six days), "Nov 12", "Nov 12, 2025". */
export function chatDay(sent: DateInput, now: DateInput = new Date()): string {
  const days = calendarDaysAgo(sent, now);
  if (days <= 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return WEEKDAYS[new Date(sent).getDay()];
  return shortDate(sent, now);
}

/** Does a message start a new day after the one before it? `before` is null for the first. */
export function startsDay(sent: DateInput, before: DateInput | null): boolean {
  return before === null || calendarDaysAgo(before, sent) !== 0;
}
