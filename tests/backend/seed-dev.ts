// Dev seeds (not migrations), for the LOCAL stack only. Every account uses one dev password.
//
// Every run starts by deleting every request, introduction, chat, connection, notification, block, report and
// QR code of all the world's accounts (also those an earlier --demo run made), and their counts
// for the block, AI and search limits (private.block_calls, ai_calls, search_counts), then builds its mode from
// there. Account ids stay the same.
// The guided tour (fixes F17): every mode marks it done for every account of the world
// (mark_tour_done), so it never covers a screen or an e2e run. --tour clears it instead
// (tour_done_at null): each account sees the tour at its next sign-in, as after onboarding.
// Asking limits (fixes F24): every account of the world skips them (private.ask_limit_exempt),
// so a builder or an e2e run can ask Sam again at once. --limits keeps them on, as on the
// hosted project.
//
//   npm --prefix tests/backend run seed
//       Agrim, Sam and Priya with profiles and nothing else: no connections, requests or chats,
//       so both journeys can start from the QR scans.
//   npm --prefix tests/backend run seed -- --connected
//       Exactly two connections: Priya-Sam and Sam-Agrim as `met` (Done-means steps 1 and 2),
//       through the real create_qr_token / redeem_qr_token.
//   --four   (with the plain seed or --connected) A fourth account, Ravi, an angel investor.
//       With --connected he has met Sam, so Sam can vouch for Agrim to Priya and Ravi at once
//       (fixes F26), and Agrim's suggested asks through Sam have two people's topics (F23).
//   --limits (with any mode) The asking limits apply to this world's accounts.
//   --tour   (with any mode) The guided tour shows at each account's next sign-in.
//   npm --prefix tests/backend run seed -- --demo[=asked|vouched|accepted] [--busy] [--many]
//       The world the design screens draw (mf/meshfolk-design-export/screens/html), with the
//       same names, faces, tags, sentences and message texts. The screens show Journey 2 at
//       different moments, which cannot all be true at once, so pick the moment:
//         asked (default)  Agrim's fundraising ask waits for Sam.
//                          Agrim: Network, SearchDirect, SearchIntro, DirectChat, PastRequests.
//                          Sam:   Inbox (with --busy: InboxBusy).
//         vouched          Sam vouched for Agrim to Priya 2 minutes ago.
//                          Priya: InboxPriya. Agrim: SearchIntro still holds.
//         accepted         Priya accepted: the group chat exists.
//                          Agrim: InboxChats, InboxDone, GroupChatAgrim. Priya: GroupChat.
//       --busy  Sam's other requests from InboxBusy (Maya, Leo, Jia through Dev, his ask to Noor).
//       --many  Everyone in People.html is Agrim's met contact: NetworkMany and People. This
//               makes Priya Agrim's contact, so the Journey 2 screens no longer match.
//   --world=<name>   (with any of the above; 1 to 12 lowercase letters or digits)
//       Seeds a separate world: every account is <name>.<key>@meshfolk.test instead of
//       <key>@meshfolk.test, with the same password, names, faces, tags and texts. A world only
//       ever connects, asks and chats inside itself, and a run cleans up only its own accounts,
//       so builders who each use their own world can seed at the same time. Never seed one
//       world from two places at once. Without --world: the default world, as before.
//       Example: npm --prefix tests/backend run seed -- --world=inbox --demo --busy
//
// Finished requests need old dates, so they are written here as `postgres`, never through an
// app-callable function. Open requests, connections and chats go through the real functions
// first; their times are then moved as `supabase_admin` with triggers off.
// Safe to run again. It refuses to run against anything but a local stack.
import { createClient } from '@supabase/supabase-js';
import pg from 'pg';
import { createApi, type MeshfolkApi } from '../../src/lib/api.ts';
import type { Database } from '../../src/lib/database.types.ts';
import { lookOf } from '../../src/lib/look.ts';
import { env } from './helpers/env.ts';

const PASSWORD = 'meshfolk-dev';
const MOMENTS = ['asked', 'vouched', 'accepted'] as const;
type Moment = (typeof MOMENTS)[number];

interface Person {
  key: string;
  first_name: string;
  bio: string | null;
  tags: string[];
  /** A look (src/lib/look.ts): the monster, 0 you, 1 sam, 2 priya, 3 ari, 4 mae, 5 omar, 6 jun, 7 lena, and what it wears. */
  avatar: number;
}

const CORE: Person[] = [
  { key: 'agrim', first_name: 'Agrim', avatar: 0,
    bio: 'Help with data pipelines, and honest feedback on hackathon projects.',
    tags: ['data-engineering', 'hackathons', 'python'] },
  { key: 'sam', first_name: 'Sam', avatar: 1,
    bio: 'Product designer. Happy to look at a landing page.',
    tags: ['product-design', 'branding', 'figma'] },
  { key: 'priya', first_name: 'Priya', avatar: 2,
    bio: "Raised two seed rounds, knows Toronto's angel investors.",
    tags: ['fundraising', 'angel-investing', 'startups'] },
];

// --four: not on any screen. Priya and Ravi share fundraising, so a topic held by two people
// leads Agrim's suggested asks through Sam.
const FOURTH: Person = { key: 'ravi', first_name: 'Ravi', avatar: lookOf(3, 2),
  bio: 'Angel investor. Happy to read a pitch deck.',
  tags: ['fundraising', 'venture-capital', 'pitch-decks'] };

// People.html (names, tags, faces). The screens show no sentence for them, so none is set. The
// frames have eight faces for twelve people; here everybody but the three of CORE wears something.
// Jun and Lena are not on any screen: they are Dev's two "people who can help" with design in
// SearchDirect, so they must stay out of Agrim's network, even with --many.
const DEMO: Person[] = [
  { key: 'dev', first_name: 'Dev', avatar: lookOf(3, 9), bio: null, tags: ['backend', 'postgres', 'scaling'] },
  { key: 'noor', first_name: 'Noor', avatar: lookOf(4, 4), bio: null, tags: ['ml-research', 'pytorch'] },
  { key: 'kai', first_name: 'Kai', avatar: lookOf(5, 2), bio: null, tags: ['mobile', 'react-native'] },
  { key: 'maya', first_name: 'Maya', avatar: lookOf(2, 6), bio: null, tags: ['growth', 'marketing'] },
  { key: 'leo', first_name: 'Leo', avatar: lookOf(3, 7), bio: null, tags: ['hardware', 'robotics'] },
  { key: 'ana', first_name: 'Ana', avatar: lookOf(4, 3), bio: null, tags: ['ux-research', 'interviews'] },
  { key: 'omar', first_name: 'Omar', avatar: lookOf(1, 5), bio: null, tags: ['pitch-decks', 'storytelling'] },
  { key: 'jia', first_name: 'Jia', avatar: lookOf(5, 4), bio: null, tags: ['data', 'sql', 'dashboards'] },
  { key: 'theo', first_name: 'Theo', avatar: lookOf(3, 8), bio: null, tags: ['security', 'infra'] },
  { key: 'zara', first_name: 'Zara', avatar: lookOf(2, 1), bio: null, tags: ['legal', 'incorporation'] },
  { key: 'jun', first_name: 'Jun', avatar: lookOf(6, 3), bio: null, tags: ['product-design', 'prototyping'] },
  { key: 'lena', first_name: 'Lena', avatar: 7, bio: null, tags: ['product-design', 'illustration'] },
];

// Texts from the screens.
const ASK = 'Hi Sam, I am looking for someone who has raised a seed round. Would you introduce me to someone you trust?';
const NOTE_IN_INBOX = 'Agrim is sharp and easy to work with. Worth twenty minutes.'; // InboxPriya, VouchConfirm
const NOTE_IN_CHAT = 'Priya, meet Agrim. He is raising a seed round. Agrim is sharp and easy to work with. Worth twenty minutes.'; // GroupChat

// ---------------------------------------------------------------------------
// Options and the local-only guard
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const usage = 'Options: [--world=<name>] [--limits] [--tour] [--connected] [--four] | --demo[=asked|vouched|accepted] [--busy] [--many]';
for (const arg of args) {
  if (!/^--(connected|four|limits|tour|busy|many|demo(=(asked|vouched|accepted))?|world(=.*)?)$/.test(arg)) throw new Error(`Unknown option ${arg}. ${usage}`);
}
const worldArgs = args.filter((a) => a.startsWith('--world'));
if (worldArgs.length > 1) throw new Error(`Give --world once. ${usage}`);
const world = worldArgs.length ? worldArgs[0].slice('--world='.length) : null;
if (world !== null && !/^[a-z0-9]{1,12}$/.test(world)) {
  throw new Error(`--world needs a name of 1 to 12 lowercase letters or digits, e.g. --world=inbox (got "${worldArgs[0]}").`);
}
/** The default world keeps its emails; a named world prefixes every one of them. */
const emailOf = (key: string) => `${world ? `${world}.` : ''}${key}@meshfolk.test`;
const demoArg = args.find((a) => a.startsWith('--demo'));
const moment: Moment | null = demoArg ? ((demoArg.split('=')[1] as Moment | undefined) ?? 'asked') : null;
const busy = args.includes('--busy');
const many = args.includes('--many');
if ((busy || many) && !moment) throw new Error(`--busy and --many go with --demo. ${usage}`);
if (args.includes('--connected') && moment) throw new Error(`--connected is for the plain seed; --demo builds its own connections. ${usage}`);
const four = args.includes('--four');
if (four && moment) throw new Error(`--four is for the plain seed and --connected. ${usage}`);
const limits = args.includes('--limits');
const tour = args.includes('--tour');

const host = new URL(env.apiUrl).hostname;
if (host !== '127.0.0.1' && host !== 'localhost') {
  throw new Error(`Refusing to seed ${env.apiUrl}: the dev seed is for the local stack only.`);
}

// ---------------------------------------------------------------------------
// Accounts
// ---------------------------------------------------------------------------

interface Account { id: string; email: string; api: MeshfolkApi }

const options = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(env.apiUrl, env.serviceRoleKey, options);

// postgres: deletes and inserts, with every trigger and foreign key working as usual.
const db = new pg.Client({ connectionString: env.dbUrl });
// supabase_admin: finds accounts by email (read only), and moves timestamps of rows the real
// functions wrote, with triggers off.
const adminDb = new pg.Client({ connectionString: env.adminDbUrl });
await db.connect();
await adminDb.connect();

const people = moment ? [...CORE, ...DEMO] : four ? [...CORE, FOURTH] : CORE;
// Every account this world has, from any earlier run (a plain run after --demo must clear the
// demo accounts too). By exact email, not by listing users: each test suite run leaves about
// 450 accounts behind, so one page of the admin user list soon misses the seed accounts.
const { rows: existing } = await adminDb.query<{ id: string; email: string }>(
  'select id, email from auth.users where email = any($1)', [[...CORE, FOURTH, ...DEMO].map((p) => emailOf(p.key))]);

async function ensureAccount(person: Person): Promise<Account> {
  const email = emailOf(person.key);
  let id = existing.find((u) => u.email === email)?.id;
  if (id) {
    const { error } = await admin.auth.admin.updateUserById(id, { password: PASSWORD, email_confirm: true });
    if (error) throw error;
  } else {
    const { data, error } = await admin.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
    if (error || !data.user) throw error ?? new Error(`could not create ${email}`);
    id = data.user.id;
  }
  const client = createClient<Database>(env.apiUrl, env.anonKey, options);
  const { error } = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (error) throw error;
  const api = createApi(client);
  await api.updateProfile({ first_name: person.first_name, bio: person.bio ?? '', tags: person.tags, avatar: person.avatar });
  return { id, email, api };
}

const acc: Record<string, Account> = {};
for (const person of people) acc[person.key] = await ensureAccount(person);

/** In person: `owner` shows a code, `scanner` scans it. */
async function meet(owner: Account, scanner: Account) {
  const { token } = await owner.api.createQrToken();
  await scanner.api.redeemQrToken(token);
}

/** The sign-in lines to copy: Agrim, Sam and Priya in full, then how many others exist. */
function printSignIn(title: string, screens: Record<string, string[]> = {}) {
  console.log(`${world ? `World "${world}"` : 'Default world'}: ${title}`);
  for (const person of CORE) {
    const list = screens[person.key] ?? [];
    console.log(`  ${person.first_name.padEnd(6)} ${acc[person.key].email.padEnd(34)} ${PASSWORD}${list.length ? `   ${list.join(', ')}` : ''}`);
  }
  const others = people.filter((p) => !CORE.includes(p));
  if (others.length) {
    console.log(`  + ${others.length} more accounts, same password: ${emailOf('<name>')} for ${others.map((p) => p.key).join(', ')}`);
  }
}

// ---------------------------------------------------------------------------
// Every run starts from an empty world
// ---------------------------------------------------------------------------

// Only this world's accounts (all of them, whichever mode made them): the clean-up never
// reaches another world.
const worldIds = [...new Set([...existing.map((u) => u.id), ...Object.values(acc).map((a) => a.id)])];
await db.query('begin');
await db.query(
  `delete from public.conversations c
    where exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.user_id = any($1))`, [worldIds]);
await db.query(
  `delete from public.intro_requests
    where requester_id = any($1) or mutual_id = any($1)
       or id in (select t.request_id from public.intro_targets t where t.target_id = any($1))`, [worldIds]);
await db.query('delete from public.introductions where introducer_id = any($1)', [worldIds]);
await db.query('delete from public.connections where user_a = any($1) or user_b = any($1)', [worldIds]);
await db.query('delete from public.notifications where user_id = any($1) or actor_id = any($1)', [worldIds]);
await db.query('delete from public.blocks where blocker_id = any($1) or blocked_id = any($1)', [worldIds]);
await db.query('delete from public.reports where reporter_id = any($1) or reported_id = any($1)', [worldIds]);
await db.query('delete from public.qr_tokens where user_id = any($1)', [worldIds]);
await db.query('delete from private.block_calls where user_id = any($1)', [worldIds]);
await db.query('delete from private.ai_calls where user_id = any($1)', [worldIds]);
await db.query('delete from private.search_counts where user_id = any($1)', [worldIds]);
await db.query('delete from private.ask_limit_exempt where user_id = any($1)', [worldIds]);
if (!limits) {
  await db.query('insert into private.ask_limit_exempt (user_id) select unnest($1::uuid[])', [Object.values(acc).map((a) => a.id)]);
}
if (tour) await db.query('update public.profiles set tour_done_at = null where id = any($1)', [worldIds]);
await db.query('commit');
// The guided tour: done through the real function, unless --tour.
if (!tour) for (const account of Object.values(acc)) await account.api.markTourDone();

// ---------------------------------------------------------------------------
// Plain seed
// ---------------------------------------------------------------------------

if (!moment) {
  if (args.includes('--connected')) {
    await meet(acc.priya, acc.sam);
    await meet(acc.sam, acc.agrim);
    if (four) await meet(acc.ravi, acc.sam);
  }
  await db.end();
  await adminDb.end();
  const connected = four ? 'Priya - Sam, Sam - Agrim and Ravi - Sam connected (met)' : 'Priya - Sam and Sam - Agrim connected (met)';
  printSignIn(`${args.includes('--connected') ? connected : 'profiles only, no connections'}${tour ? '; the tour shows at sign-in' : ''}`);
  process.exit(0);
}

// ---------------------------------------------------------------------------
// Demo world
// ---------------------------------------------------------------------------

const { agrim, sam, priya, dev, noor, kai, maya, leo, ana, omar, jia, theo, zara, jun, lena } = acc;

async function retime(text: string, params: unknown[]) {
  await adminDb.query('begin');
  try {
    await adminDb.query('set local session_replication_role = replica');
    await adminDb.query(text, params);
    await adminDb.query('commit');
  } catch (error) {
    await adminDb.query('rollback');
    throw error;
  }
}

// Times. Fixed dates are the ones the screens print; the year is the last one in which they
// are in the past. "Read 12:41" is the last 12:41 that is a few minutes ago.
const now = new Date();
const year = now >= new Date(now.getFullYear(), 10, 30) ? now.getFullYear() : now.getFullYear() - 1;
const on = (month: number, day: number, hour = 12, minute = 0) => new Date(year, month - 1, day, hour, minute);
const ago = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
const anchor = new Date(now);
anchor.setHours(12, 41, 0, 0);
if (anchor.getTime() > now.getTime() - 5 * 60_000) anchor.setDate(anchor.getDate() - 1);
const at = (minutes: number) => new Date(anchor.getTime() + minutes * 60_000);

// 1. Connections, through real scans, then dated. The dates order the Network bloom as drawn:
// Sam, Dev, Noor, Kai (and with --many: Sam, Priya, Dev, Noor, Kai, Maya, Leo, Ana, ...).
async function meetOn(owner: Account, scanner: Account, date: Date) {
  await meet(owner, scanner);
  await retime(
    `update public.connections set created_at = $3
      where (user_a = $1 and user_b = $2) or (user_a = $2 and user_b = $1)`, [owner.id, scanner.id, date]);
  await retime(
    `update public.meetings set met_at = $3
      where user_low = least($1::uuid, $2::uuid) and user_high = greatest($1::uuid, $2::uuid)`, [owner.id, scanner.id, date]);
}
await meetOn(sam, agrim, on(11, 12)); // PersonSheet: "Met in person, Nov 12"
await meetOn(dev, agrim, on(11, 5));
await meetOn(noor, agrim, on(10, 28));
await meetOn(kai, agrim, on(10, 15));
await meetOn(priya, sam, on(9, 1));
await meetOn(jun, dev, on(8, 20));
await meetOn(lena, dev, on(8, 21));
if (busy) {
  await meetOn(maya, sam, on(8, 10));
  await meetOn(leo, sam, on(8, 5));
  await meetOn(noor, sam, on(8, 1));
  await meetOn(dev, sam, on(7, 20));
  await meetOn(jia, dev, on(7, 15));
}

// 2. Direct chats (DirectChat, InboxChats). The two screens disagree: InboxChats previews
// "Sure. Send it over." as Sam's last line, DirectChat shows a newer line from Agrim. This
// follows DirectChat, so the Chats list previews Agrim's line.
async function send(from: Account, conversation: string, body: string, date: Date) {
  const message = await from.api.sendMessage({ conversation_id: conversation, body });
  await retime('update public.messages set created_at = $2 where id = $1', [message.id, date]);
}
async function readAt(conversation: string, who: Account, date: Date) {
  await retime('update public.conversation_members set read_at = $3 where conversation_id = $1 and user_id = $2',
    [conversation, who.id, date]);
}
async function startedAt(conversation: string, date: Date) {
  await retime('update public.conversations set created_at = $2 where id = $1', [conversation, date]);
  await retime('update public.conversation_members set joined_at = $2 where conversation_id = $1', [conversation, date]);
}

const withSam = await agrim.api.openDirectChat(sam.id);
await startedAt(withSam, at(-30));
await send(agrim, withSam, 'Hey Sam, could you look over our landing page this week?', at(-30));
await send(sam, withSam, 'Sure. Send it over.', at(-25));
await send(agrim, withSam, 'Here it is. The hero is the part I am least sure about.', at(-20));
await readAt(withSam, sam, at(0)); // "Read 12:41"
await readAt(withSam, agrim, at(0));

const withDev = await agrim.api.openDirectChat(dev.id);
await startedAt(withDev, on(11, 8, 18, 30));
await send(dev, withDev, 'See you at the demo.', on(11, 8, 18, 30));
await readAt(withDev, dev, on(11, 8, 18, 30));
await readAt(withDev, agrim, on(11, 8, 19, 0));

// 3. Finished requests, written as postgres with the dates the screens print. The request row,
// then (with a target) its one intro_targets row (fixes F26):
//   accepted         request accepted, closed at the answer; the target row accepted.
//   closed, passed   the mutual passed: no target row. The asker reads Closed from day 7.
//   pending_vouch    nobody acted; it reads Closed once its 7 days are over.
interface Finished {
  requester: Account; mutual: Account; target?: Account; tags: string[]; message: string; note?: string;
  status: 'accepted' | 'closed' | 'pending_vouch'; reason?: 'passed'; closedBy?: Account;
  created: Date; vouched?: Date; answered?: Date; closed?: Date;
}
async function insertFinished(r: Finished) {
  const finished = r.status === 'accepted' ? r.answered : r.closed;
  const { rows: [{ id }] } = await db.query<{ id: string }>(
    `insert into public.intro_requests
       (requester_id, mutual_id, message, tags, status, close_reason, closed_by,
        created_at, vouched_at, closed_at, updated_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8::timestamptz, $9::timestamptz, $10::timestamptz,
             coalesce($10::timestamptz, $9::timestamptz, $8::timestamptz))
     returning id`,
    [r.requester.id, r.mutual.id, r.message, r.tags, r.status,
     r.reason ?? null,
     r.closedBy?.id ?? null,
     r.created, r.vouched ?? null, finished ?? null]);
  if (!r.target) return;
  await db.query(
    `insert into public.intro_targets
       (request_id, target_id, vouch_note, status, answered_at, created_at, updated_at)
     values ($1, $2, $3, 'accepted', $4::timestamptz, $5::timestamptz, $4::timestamptz)`,
    [id, r.target.id, r.note, r.answered, r.vouched]);
}
// InboxDone: "You asked Kai. Design. Last week. Closed" (Kai passed; still in Inbox).
await insertFinished({ requester: agrim, mutual: kai, tags: ['design'], status: 'closed', reason: 'passed', closedBy: kai,
  message: 'Hi Kai, could you introduce me to a designer for our app?', created: ago(8 * 1440), closed: ago(5 * 1440) });
// PastRequests, Agrim's view.
await insertFinished({ requester: agrim, mutual: sam, target: omar, tags: ['fundraising'], status: 'accepted',
  message: 'Hi Sam, do you know someone who has pitched angel investors?', note: 'Agrim does his homework. Worth a coffee.',
  created: on(11, 20, 10), vouched: on(11, 20, 15), answered: on(11, 21, 9) });
await insertFinished({ requester: agrim, mutual: kai, tags: ['design'], status: 'closed', reason: 'passed', closedBy: kai,
  message: 'Hi Kai, do you know a designer who likes data-heavy screens?', created: on(11, 18, 10), closed: on(11, 18, 18) });
await insertFinished({ requester: agrim, mutual: noor, tags: ['ml-hiring'], status: 'pending_vouch', // expired on day 7
  message: 'Hi Noor, who would you trust to help us hire for ML?', created: on(11, 9, 10) });
await insertFinished({ requester: leo, mutual: agrim, target: priya, tags: ['fundraising'], status: 'accepted',
  message: 'Hi Agrim, do you know anyone who has raised money for a hardware startup?', note: 'Leo builds robots that work. Worth a call.',
  created: on(10, 30, 9), vouched: on(10, 30, 14), answered: on(10, 31, 10) });
await insertFinished({ requester: maya, mutual: agrim, tags: ['growth'], status: 'closed', reason: 'passed', closedBy: agrim,
  message: 'Hi Agrim, do you know anyone who has grown a developer tool?', created: on(10, 21, 10), closed: on(10, 21, 16) });

// 4. Journey 2 at the chosen moment, through the real functions.
const journey = await agrim.api.createIntroRequest({ mutual_id: sam.id, message: ASK, tags: ['fundraising'] });
let group: string | null = null;
if (moment === 'vouched') {
  await sam.api.submitVouch({ request_id: journey, targets: [{ target_id: priya.id, note: NOTE_IN_INBOX }] });
  await retime('update public.intro_requests set created_at = $2, vouched_at = $3 where id = $1', [journey, ago(40), ago(2)]);
  await retime('update public.intro_targets set created_at = $2 where request_id = $1', [journey, ago(2)]);
}
if (moment === 'accepted') {
  await sam.api.submitVouch({ request_id: journey, targets: [{ target_id: priya.id, note: NOTE_IN_CHAT }] });
  ({ conversation_id: group } = await priya.api.respondToIntro(journey, true));
  await retime('update public.intro_requests set created_at = $2, vouched_at = $3, closed_at = $4 where id = $1',
    [journey, at(-60), at(-50), at(-9)]);
  await retime('update public.intro_targets set created_at = $2, answered_at = $3 where request_id = $1',
    [journey, at(-50), at(-9)]);
  await retime(
    `update public.connections set created_at = $3
      where kind = 'introduced' and ((user_a = $1 and user_b = $2) or (user_a = $2 and user_b = $1))`, [agrim.id, priya.id, at(-9)]);
  await startedAt(group!, at(-9));
  await retime(`update public.messages set created_at = $2 where conversation_id = $1 and kind in ('system', 'intro')`, [group, at(-9)]);
  await send(agrim, group!, 'Thanks Sam. Priya, would you have twenty minutes this week?', at(-5));
  await send(priya, group!, 'Happy to. Thursday morning works.', at(-1));
  await readAt(group!, agrim, at(0));
  await readAt(group!, sam, at(0));
  await readAt(group!, priya, at(-1));
}

// 5. Sam's other requests (InboxBusy), dated as drawn.
if (busy) {
  const fromMaya = await maya.api.createIntroRequest({ mutual_id: sam.id, tags: ['growth'],
    message: 'Hi Sam, do you know anyone who has grown a consumer app?' });
  await retime('update public.intro_requests set created_at = $2 where id = $1', [fromMaya, ago(60)]);
  const fromLeo = await leo.api.createIntroRequest({ mutual_id: sam.id, tags: ['product-design'],
    message: 'Hi Sam, could you introduce me to a designer for a robot control panel?' });
  await retime('update public.intro_requests set created_at = $2 where id = $1', [fromLeo, ago(20 * 60)]);
  const fromJia = await jia.api.createIntroRequest({ mutual_id: dev.id, tags: ['product-design'],
    message: 'Hi Dev, could you introduce me to someone who designs dashboards?' });
  await dev.api.submitVouch({ request_id: fromJia, targets: [{ target_id: sam.id, note: 'Jia builds dashboards people use. Worth a chat.' }] });
  await retime('update public.intro_requests set created_at = $2, vouched_at = $3 where id = $1', [fromJia, ago(40 * 60), ago(26 * 60)]);
  await retime('update public.intro_targets set created_at = $2 where request_id = $1', [fromJia, ago(26 * 60)]);
  const toNoor = await sam.api.createIntroRequest({ mutual_id: noor.id, tags: ['ml-hiring'],
    message: 'Hi Noor, we are hiring our first ML engineer. Who would you trust?' });
  await retime('update public.intro_requests set created_at = $2 where id = $1', [toNoor, ago(2 * 1440)]);
}

// 6. Everyone in People.html as Agrim's met contact (NetworkMany, People).
if (many) {
  const order: [Account, Date][] = [
    [priya, on(11, 10)], [maya, on(10, 10)], [leo, on(10, 5)], [ana, on(10, 1)],
    [omar, on(9, 25)], [jia, on(9, 20)], [theo, on(9, 15)], [zara, on(9, 10)],
  ];
  for (const [person, date] of order) await meetOn(person, agrim, date);
}

// 7. The dates moved with triggers off, so the kept last activity follows them here.
await db.query(
  `update public.connections
      set last_activity_at = greatest(created_at, private.newest_shared_message(user_a, user_b))
    where user_a = any($1::uuid[])`, [Object.values(acc).map((a) => a.id)]);

await db.end();
await adminDb.end();

const flags = [`demo, moment ${moment}`, busy && '--busy', many && '--many', tour && '--tour'].filter(Boolean).join(', ');
// Which screens each account can be compared with in this world.
const always = ['DirectChat', 'PastRequests'];
const afterAccept = moment === 'accepted' ? ['InboxChats', 'InboxDone', 'GroupChatAgrim'] : [];
const screens: Record<string, string[]> = {
  agrim: many
    ? ['NetworkMany', 'People', ...always, ...afterAccept]
    : ['Network', 'SearchDirect ("I need help with design")',
       ...(moment === 'accepted' ? [] : ['SearchIntro ("Who knows fundraising?")']), ...always, ...afterAccept],
  sam: moment === 'asked' && !many ? [busy ? 'InboxBusy' : 'Inbox'] : [],
  priya: { asked: [], vouched: ['InboxPriya'], accepted: ['GroupChat'] }[moment],
};
printSignIn(flags, screens);
