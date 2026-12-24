// "Download my data" as a page to read: one HTML file with no script, no picture and no request to
// anywhere, so it opens the same in ten years and on a plane. Pure: the answer in, the page out.
//
// Every word a person wrote passes through `safe`. The page follows the reader's light or dark
// setting with the browser's own colours.
import { dayKey, dayLong, regionOf, timeLabel, type Region } from '@/components/calendar';
import type { MyData } from '@/lib/api.types';
import { joinNames } from '@/lib/format';
import { formatTag } from '@/lib/tags';

const safe = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const HOW = { scan: 'by scan', bump: 'by bump', link: 'by link' } as const;
const STATUS = { waiting: 'Waiting', accepted: 'Accepted', opened: 'Both said yes', closed: 'Closed' } as const;
const LINK_ASK = { asked: 'Waiting for their yes', connected: 'Connected', closed: 'Closed' } as const;
const ANSWER = { yes: 'You said yes', no: 'You said not now' } as const;
/** The cards of getNextStep(), by kind. */
const CARD: Partial<Record<string, string>> = {
  link_ask: 'Someone scanned your code',
  answer_ask: 'Someone asked you for help',
  answer_offer: 'Someone would like to introduce you',
  opened: 'You were introduced to someone',
  ask_found: 'Someone may help with what you are looking for',
  met: 'People you met the day before',
  thanks: 'Say how an introduction went',
  ask_closed: 'Your ask has closed',
};

/** One entry: what it is, when, and what was written. */
type Entry = { head: string; when?: string; lines?: (string | null)[] };

function section(title: string, entries: Entry[], none: string): string {
  const body = entries.length
    ? entries
        .map(({ head, when, lines = [] }) => {
          const text = lines.filter((line): line is string => Boolean(line)).map((line) => `<p>${safe(line)}</p>`);
          return `<li><h3>${safe(head)}</h3>${when ? `<p class="when">${safe(when)}</p>` : ''}${text.join('')}</li>`;
        })
        .join('\n')
    : '';
  return `<section><h2>${safe(title)}</h2>${body ? `<ul>\n${body}\n</ul>` : `<p>${safe(none)}</p>`}</section>`;
}

export function exportPage(data: MyData, locale: string): string {
  const region: Region = regionOf(locale);
  const day = (iso: string) => dayLong(dayKey(new Date(iso)), region);
  const moment = (iso: string) => {
    const at = new Date(iso);
    const time = `${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}`;
    return `${day(iso)}, ${timeLabel(time, region)}`;
  };
  const tagged = (tags: readonly string[]) => (tags.length ? `Tags: ${tags.map(formatTag).join(', ')}` : null);
  const yes = (on: boolean) => (on ? 'on' : 'off');
  const { profile, settings } = data;

  const parts = [
    section(
      'You',
      [
        {
          head: profile.first_name,
          when: `Joined ${day(profile.joined_at)}`,
          lines: [profile.sentence, tagged(profile.tags), profile.email && `Email: ${profile.email}`],
        },
      ],
      '',
    ),
    section(
      'Your connections',
      data.connections.map((c) => ({
        head: c.first_name,
        // Where we met says when we connected; the day stands alone only without a meeting.
        when: c.introduced_by
          ? `Introduced by ${c.introduced_by}, ${day(c.connected_at)}`
          : c.meetings.length
            ? undefined
            : `Connected, ${day(c.connected_at)}`,
        lines: [
          ...c.meetings.map((m) => `Met ${day(m.met_at)}${m.how ? `, ${HOW[m.how]}` : ''}`),
          c.note && `Your line: ${c.note.text}`,
        ],
      })),
      'Nobody yet.',
    ),
    section(
      'Codes you opened as a link',
      data.link_asks.map((a) => ({
        head: a.first_name ? `You asked ${a.first_name} to connect` : 'You asked someone to connect',
        when: `${moment(a.asked_at)}. ${LINK_ASK[a.status]}`,
      })),
      'None in the last 7 days.',
    ),
    section(
      'What you asked for',
      data.asks.map((a) => ({
        head: `You asked ${a.asked}`,
        when: `${moment(a.asked_at)}. ${STATUS[a.status]}`,
        lines: [
          a.message,
          tagged(a.tags),
          a.helped ? `${a.asked} helped you.` : null,
          a.introduced_to && `You were introduced to ${a.introduced_to}.`,
        ],
      })),
      'Nothing yet.',
    ),
    section(
      'Still looking for',
      data.kept_asks.map((k) => ({
        head: k.message,
        when: `Kept ${day(k.kept_at)}, until ${day(k.closes_at)}`,
        lines: [tagged(k.tags), ...k.found.map((f) => `You heard about ${f.first_name}, ${day(f.told_at)}`)],
      })),
      'None.',
    ),
    // Asked to, or on your own idea: both in the order they were made.
    section(
      'People you introduced',
      [
        ...data.vouches.map((v) => ({
          at: v.vouched_at,
          head: `${v.for} to ${v.to}`,
          when: moment(v.vouched_at),
          lines: [`${v.for} asked you.`, `You wrote: ${v.note}`],
        })),
        ...data.introductions.map((i) => ({
          at: i.made_at,
          // Empty when both have deleted their accounts.
          head: joinNames(i.people.map((p) => p.first_name)) || 'Two people who are no longer here',
          when: `${moment(i.made_at)}. ${STATUS[i.status]}`,
          lines: i.people.map((p) => `To ${p.first_name} you wrote: ${p.note}`),
        })),
      ].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)),
      'Nobody yet.',
    ),
    section(
      'Introductions offered to you',
      data.introduced.map((i) => ({
        head: `From ${i.by}`,
        when: moment(i.offered_at),
        lines: [
          i.answer && `${ANSWER[i.answer]}${i.answered_at ? `, ${moment(i.answered_at)}` : ''}.`,
          i.introduced_to && `You were introduced to ${i.introduced_to}.`,
        ],
      })),
      'None yet.',
    ),
    section(
      'Messages you wrote',
      data.messages.map((m) => ({
        head: m.chat_with.length ? `To ${joinNames(m.chat_with)}` : 'In a chat that is empty now',
        when: moment(m.sent_at),
        lines: [m.body],
      })),
      'None yet.',
    ),
    section(
      'People you blocked',
      data.blocked.map((b) => ({ head: b.first_name, when: day(b.blocked_at) })),
      'Nobody.',
    ),
    section(
      'Cards you closed',
      data.closed_steps.map((c) => ({ head: CARD[c.kind] ?? 'A card on Network', when: day(c.closed_at) })),
      'None.',
    ),
    section(
      'Your settings',
      [
        {
          head: 'How the app is set',
          lines: [
            `AI helper ${yes(settings.ai_enabled === true)}`,
            `Introductions ${yes(settings.notifications.introductions)}, messages ${yes(settings.notifications.messages)}, reminders ${yes(settings.notifications.reminders)}`,
            settings.notifications.paused_until && `On a break until ${moment(settings.notifications.paused_until)}`,
            `Time zone: ${settings.time_zone}`,
            profile.adult_confirmed_at && `You said you are 18 or older on ${day(profile.adult_confirmed_at)}`,
            settings.muted_chats.length
              ? `Muted chats with ${settings.muted_chats.map((names) => joinNames(names)).join('; ')}`
              : null,
          ],
        },
      ],
      '',
    ),
  ];

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>Your meshfolk data</title>
<style>
:root { color-scheme: light dark }
body { font: 1rem/1.5 system-ui, sans-serif; max-width: 40rem; margin: 0 auto; padding: 2rem 1rem 4rem }
h1 { font-size: 1.75rem; line-height: 1.2; margin: 0 }
h2 { font-size: 1.25rem; margin: 2.5rem 0 0 }
h3 { font-size: 1rem; margin: 0 }
ul { list-style: none; margin: 0; padding: 0 }
li { padding: 0.75rem 0; border-bottom: 1px solid ButtonBorder; break-inside: avoid }
p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere }
.when { font-size: 0.875rem; opacity: 0.75 }
</style>
</head>
<body>
<h1>Your meshfolk data</h1>
<p class="when">Made ${safe(moment(data.exported_at))}. Messages that others wrote to you are not in it.</p>
${parts.join('\n')}
</body>
</html>
`;
}
