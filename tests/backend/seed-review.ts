// Review world for Apple's Beta App Review, for the LOCAL stack or the HOSTED project.
//
// The reviewer is alone and cannot scan anyone's code, so a new account shows an empty
// network. This makes one login that already has two connections and one request waiting:
//   review-agrim@meshfolk.test   The reviewer's login. Met Sam and Priya: two real scans
//                                (create_qr_token, redeem_qr_token), Sam the newer one.
//   review-sam@meshfolk.test     Asks Agrim for someone who has raised a seed round (tag
//                                fundraising). It waits in Agrim's Inbox; Priya is the match.
//   review-priya@meshfolk.test   Agrim's contact only. Sam and Priya are not connected.
// The hyphen keeps these apart from every world of seed-dev.ts (<world>.<key>@meshfolk.test),
// also one named "review".
// Names, sentences, tags and faces are the design's cast (CORE in seed-dev.ts). No chats, no
// blocks, and the guided tour left as it is (a new account sees it once, at its first sign-in).
// Every row comes from the app's own functions, called as each person through createApi: no
// database connection, no retiming, no AI helper (it works with the helper off). The request reads as waiting for 7 days
// (private.request_ttl), then as closed: run the script again before a review after that.
//
//   npm --prefix tests/backend run seed:review -- --local
//       The local stack: URL and keys from `supabase status`, as helpers/env.ts reads them.
//   npm --prefix tests/backend run seed:review -- --hosted
//       The project of `[remotes.hosted] project_id` in supabase/config.toml, at
//       https://<ref>.supabase.co. Keys come from `supabase projects api-keys --reveal` (the
//       Supabase CLI login) inside this process; no key is printed, logged or written. Admin
//       calls use the secret key (`sb_secret_...`, the legacy service_role key only if the
//       project has none), sign-ins the publishable key the app uses.
//   --dry-run   (with either target) Read only: prints the target URL, the key names found,
//       that Auth answers and accepts the admin key, that the app's functions are there, and
//       what a run would do. No account is created, changed or deleted.
// There is no default target: give --local or --hosted.
//
// The password: new on every run, the same for the three accounts, 16 characters (14
// lowercase letters, then 2 digits; no i, l, o, 0 or 1), so it is easy to type on a phone.
// It is printed once at the end, with the three emails, and never written anywhere. Put it in
// App Store Connect as the sign-in for Beta App Review.
//
// Safe to run again: a rerun brings the world back to exactly this state. For each of the
// three emails it looks the account up by that exact address (the admin generate_link call
// of type recovery: it sends no mail, answers "not found" for a missing address, and lists
// no other user), sets the new password, signs in and calls delete_account() as that person
// (which also removes the system lines that carry their name), then makes the three accounts
// afresh, with a confirmed email (so they can sign in with email confirmation on or off).
// What it touches on hosted: those three accounts and what hangs off them, never another
// account. A connection, request or chat a real person has with one of them goes with it, as
// when the account deletes itself in the app. Sign-ins: 3 on a first run, 6 on a rerun
// (hosted allows 30 per 5 minutes per IP address).
import { execFileSync } from 'node:child_process';
import { randomInt, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { createApi, type MeshfolkApi } from '../../src/lib/api.ts';
import type { Database } from '../../src/lib/database.types.ts';

const repoRoot = path.resolve(import.meta.dirname, '../..');

interface Person {
  key: 'agrim' | 'sam' | 'priya';
  first_name: string;
  bio: string;
  tags: string[];
  /** The app's face order: 0 you, 1 sam, 2 priya. */
  avatar: number;
}

// CORE in seed-dev.ts.
const CAST: Person[] = [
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
const emailOf = (key: string) => `review-${key}@meshfolk.test`;

// The design's ask (Agrim to Sam in the Done-means run), here from Sam to Agrim. Its tag is one
// of Priya's and none of Agrim's other contacts', so get_vouch_candidates() gives Agrim Priya.
const ASK = 'Hi Agrim, I am looking for someone who has raised a seed round. Would you introduce me to someone you trust?';
const ASK_TAGS = ['fundraising'];
/** private.request_ttl(): an open request reads as closed after this many days. */
const REQUEST_DAYS = 7;

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

const args = process.argv.slice(2);
const usage = 'Options: --local | --hosted, and --dry-run to look without changing anything.';
for (const arg of args) {
  if (!['--local', '--hosted', '--dry-run'].includes(arg)) throw new Error(`Unknown option ${arg}. ${usage}`);
}
const local = args.includes('--local');
const hosted = args.includes('--hosted');
if (local === hosted) throw new Error(`Give exactly one target, --local or --hosted. ${usage}`);
const dryRun = args.includes('--dry-run');

// ---------------------------------------------------------------------------
// The target: URL and keys, read at run time
// ---------------------------------------------------------------------------

interface Key { name: string; value: string }
interface Target {
  label: string;
  url: string;
  /** Sign-ins and the app's calls, as in the app. */
  userKey: Key;
  /** Auth admin calls only. Never printed. */
  adminKey: Key;
  /** Every key found, as "name (length)". */
  found: string[];
}

/** Runs a CLI command for its stdout. On failure the error carries stderr only, never stdout (it may hold keys). */
function stdoutOf(command: string, commandArgs: string[]): string {
  try {
    return execFileSync(command, commandArgs, { cwd: repoRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } catch (error) {
    const { status, stderr } = error as { status?: number; stderr?: string };
    const why = (stderr ?? '').split('\n').filter((l) => l.trim() && !/new version|updating regularly/i.test(l)).join(' ');
    throw new Error(`\`${command} ${commandArgs.join(' ')}\` failed (exit ${status ?? '?'}): ${why || 'no message'}`);
  }
}

/** JSON.parse quotes the text it fails on, which may hold keys: fail without it. */
function parseJson(text: string, what: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${what} did not print JSON.`);
  }
}

const describeKey = (key: Key) => `${key.name} (${key.value.length} chars)`;

function localTarget(): Target {
  const status = parseJson(stdoutOf('supabase', ['status', '-o', 'json']), '`supabase status`') as Record<string, unknown>;
  const text = (name: string): Key | null => {
    const value = status[name];
    return typeof value === 'string' && value ? { name, value } : null;
  };
  const url = text('API_URL')?.value;
  if (!url) throw new Error('`supabase status` has no API_URL: is the local stack running?');
  const host = new URL(url).hostname;
  if (host !== '127.0.0.1' && host !== 'localhost') throw new Error(`Refusing --local for ${url}: not a local address.`);
  // The same kinds of key as hosted, so a local run takes the same path.
  const userKey = text('PUBLISHABLE_KEY') ?? text('ANON_KEY');
  const adminKey = text('SECRET_KEY') ?? text('SERVICE_ROLE_KEY');
  if (!userKey || !adminKey) throw new Error('`supabase status` lacks a publishable (or anon) key or a secret (or service role) key.');
  const found = ['PUBLISHABLE_KEY', 'ANON_KEY', 'SECRET_KEY', 'SERVICE_ROLE_KEY']
    .map(text).filter((k): k is Key => k !== null).map(describeKey);
  return { label: 'local stack', url, userKey, adminKey, found };
}

/** `[remotes.hosted] project_id` in supabase/config.toml. */
function hostedRef(): string {
  const config = readFileSync(path.join(repoRoot, 'supabase/config.toml'), 'utf8');
  const after = config.split(/^\[remotes\.hosted\][ \t]*$/m)[1];
  const block = after?.split(/^\[/m)[0] ?? '';
  const ref = /^[ \t]*project_id[ \t]*=[ \t]*"([^"]*)"/m.exec(block)?.[1];
  if (!ref || !/^[a-z]{20}$/.test(ref)) throw new Error('No 20-letter project_id under [remotes.hosted] in supabase/config.toml.');
  return ref;
}

interface CliKey { name?: unknown; type?: unknown; api_key?: unknown }

function hostedTarget(): Target {
  const ref = hostedRef();
  // --reveal: without it the CLI masks the secret key. Legacy keys come in full either way.
  const listed = parseJson(stdoutOf('supabase', ['projects', 'api-keys', `--remote=${ref}`, '--reveal', '-o', 'json']),
    '`supabase projects api-keys`');
  if (!Array.isArray(listed)) throw new Error('`supabase projects api-keys` did not print a list.');
  const keys = (listed as CliKey[]).flatMap((k) =>
    typeof k.name === 'string' && typeof k.type === 'string' && typeof k.api_key === 'string' && k.api_key
      ? [{ name: `${k.type} "${k.name}"`, type: k.type, legacyName: k.name, value: k.api_key }]
      : []);
  const pick = (type: string, legacyName: string): Key | null => {
    const key = keys.find((k) => k.type === type) ?? keys.find((k) => k.type === 'legacy' && k.legacyName === legacyName);
    return key ? { name: key.name, value: key.value } : null;
  };
  const userKey = pick('publishable', 'anon');
  const adminKey = pick('secret', 'service_role');
  if (!userKey || !adminKey) throw new Error('The hosted project lacks a publishable (or anon) key or a secret (or service_role) key.');
  if (!/^[\w.-]+$/.test(adminKey.value)) throw new Error(`The CLI returned ${adminKey.name} masked: its login may not read secret keys.`);
  return { label: `hosted project ${ref}`, url: `https://${ref}.supabase.co`, userKey, adminKey, found: keys.map(describeKey) };
}

const target = local ? localTarget() : hostedTarget();

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------

const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
const admin = createClient(target.url, target.adminKey.value, options);
const newUserClient = () => createClient<Database>(target.url, target.userKey.value, options);

// ---------------------------------------------------------------------------
// Read-only checks, before any change (and all of --dry-run)
// ---------------------------------------------------------------------------

console.log(`Target: ${target.label}, ${target.url}${dryRun ? ' (dry run: nothing changes)' : ''}`);
console.log(`  Keys found: ${target.found.join(', ')}`);
console.log(`  Using ${target.userKey.name} for sign-ins and ${target.adminKey.name} for admin calls.`);

const health = await fetch(`${target.url}/auth/v1/health`, { headers: { apikey: target.userKey.value } });
if (!health.ok) throw new Error(`Auth answered ${health.status} to /auth/v1/health.`);
const { version } = (await health.json()) as { version?: string };
const settingsResponse = await fetch(`${target.url}/auth/v1/settings`, { headers: { apikey: target.userKey.value } });
if (!settingsResponse.ok) throw new Error(`Auth answered ${settingsResponse.status} to /auth/v1/settings.`);
const settings = (await settingsResponse.json()) as {
  external?: { email?: boolean }; disable_signup?: boolean; mailer_autoconfirm?: boolean;
};
if (settings.external?.email !== true) throw new Error('Email sign-in is off on the target, so the reviewer could not sign in.');
console.log(`  Auth answers: ${version ?? 'version unknown'}; email sign-in on, sign-up ${settings.disable_signup ? 'off' : 'on'}, ` +
  `email confirmation ${settings.mailer_autoconfirm ? 'off' : 'on'} (the admin API creates the accounts confirmed).`);

// The admin key: look up a random id that no account has. Reads no user.
const probe = await admin.auth.admin.getUserById(randomUUID());
if (probe.error?.status !== 404) {
  throw new Error(`Auth did not accept ${target.adminKey.name} for admin calls (${probe.error?.status ?? 200} ${probe.error?.code ?? ''}).`);
}
console.log(`  Auth accepts ${target.adminKey.name} for admin calls (a random id: user_not_found).`);

// The app's functions: get_my_profile() came in the same migration as delete_account(). Signed
// out it answers "permission denied"; a missing function answers PGRST202.
const signedOutCall = await newUserClient().rpc('get_my_profile');
if (signedOutCall.error?.code === 'PGRST202') throw new Error('get_my_profile() is missing on the target: push the migrations first.');
console.log(`  The app's functions are there (get_my_profile signed out: ${signedOutCall.error?.code ?? 'no error'}).`);

if (dryRun) {
  console.log('A run would:');
  console.log(`  1. Look up ${CAST.map((p) => emailOf(p.key)).join(', ')}, each by its exact email (admin`);
  console.log('     generate_link, type recovery: sends no mail, lists no user). For each that exists: set the new');
  console.log('     password, sign in and call delete_account() as that person. A dry run cannot say which exist:');
  console.log('     the lookup writes a recovery token.');
  console.log('  2. Create the three accounts afresh, email confirmed, with one new password; sign in as each and');
  console.log("     set the profile (the design's names, sentences, tags and faces).");
  console.log('  3. Priya shows a code and Agrim scans it; Sam shows a code and Agrim scans it. Sam and Priya stay apart.');
  console.log(`  4. Sam asks Agrim (tags: ${ASK_TAGS.join(', ')}): "${ASK}"`);
  console.log("  5. Check the world with Agrim's, Sam's and Priya's own reads, then print the emails and the password once.");
  console.log('  Sign-ins: 3 on a first run, 6 on a rerun. Admin calls: this check, then a lookup and a create per');
  console.log('  account, plus a password change for each that existed (7 on a first run, 10 on a rerun).');
  process.exit(0);
}

// ---------------------------------------------------------------------------
// The run
// ---------------------------------------------------------------------------

/** 14 lowercase letters, then 2 digits: one switch to the digit keys on a phone. No i, l, o, 0 or 1. */
function makePassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz';
  const digits = '23456789';
  const pick = (set: string, count: number) => Array.from({ length: count }, () => set[randomInt(set.length)]).join('');
  return pick(letters, 14) + pick(digits, 2);
}
const password = makePassword();

interface Account { id: string; email: string; api: MeshfolkApi }

/** Signs in with this run's password; the session must be that account's. */
async function signIn(email: string, id: string): Promise<Account> {
  const client = newUserClient();
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error || !data.user) throw error ?? new Error(`No session for ${email}.`);
  if (data.user.id !== id || data.user.email !== email) throw new Error(`Signing in as ${email} gave another account.`);
  return { id, email, api: createApi(client) };
}

/** The account with exactly this email, or null. Never lists users. */
async function findAccount(email: string): Promise<string | null> {
  const { data, error } = await admin.auth.admin.generateLink({ type: 'recovery', email });
  if (error) {
    if (error.status === 404 && error.code === 'user_not_found') return null;
    throw error;
  }
  if (!data.user || data.user.email !== email) throw new Error(`The lookup of ${email} returned another account.`);
  return data.user.id;
}

// 1. An earlier run's accounts go, through the app's own delete_account().
const removed: string[] = [];
for (const person of CAST) {
  const email = emailOf(person.key);
  const id = await findAccount(email);
  if (!id) continue;
  const { error } = await admin.auth.admin.updateUserById(id, { password, email_confirm: true });
  if (error) throw error;
  const old = await signIn(email, id);
  await old.api.deleteAccount();
  removed.push(email);
}
console.log(removed.length ? `Deleted the earlier ${removed.join(', ')}.` : 'No earlier review accounts.');

// 2. Three new accounts, confirmed, each with its profile.
const acc = {} as Record<Person['key'], Account>;
for (const person of CAST) {
  const email = emailOf(person.key);
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw error ?? new Error(`Could not create ${email}.`);
  acc[person.key] = await signIn(email, data.user.id);
  await acc[person.key].api.updateProfile({
    first_name: person.first_name, bio: person.bio, tags: person.tags, avatar: person.avatar,
  });
}
const { agrim, sam, priya } = acc;

// 3. In person: `owner` shows a code, `scanner` scans it. Sam second, so he is Agrim's closest.
async function meet(owner: Account, scanner: Account) {
  const { token } = await owner.api.createQrToken();
  await scanner.api.redeemQrToken(token);
}
await meet(priya, agrim);
await meet(sam, agrim);

// 4. Sam's ask waits for Agrim.
const requestId = await sam.api.createIntroRequest({ mutual_id: agrim.id, message: ASK, tags: ASK_TAGS });

// 5. The world as the app reads it.
function check(ok: boolean, what: string) {
  if (!ok) throw new Error(`The review world is not as intended: ${what}.`);
}
const sorted = (list: string[]) => [...list].sort().join(',');
const agrimNetwork = await agrim.api.getNetwork();
check(sorted(agrimNetwork.map((c) => `${c.id}:${c.kind}`)) === sorted([`${sam.id}:met`, `${priya.id}:met`]),
  'Agrim has Sam and Priya as met contacts, and nobody else');
const inbox = await agrim.api.getInbox();
check(inbox.length === 1 && inbox[0].id === requestId && inbox[0].role === 'mutual' &&
  inbox[0].status === 'needs_answer' && inbox[0].requester.id === sam.id, "Agrim's Inbox holds Sam's request only, needing his answer");
const candidates = await agrim.api.getVouchCandidates(requestId);
check(candidates.length === 1 && candidates[0].id === priya.id && candidates[0].matched_tags.includes(ASK_TAGS[0]),
  'Priya is the one contact who matches');
check(sorted((await sam.api.getNetwork()).map((c) => c.id)) === agrim.id, "Sam's network is Agrim only");
check(sorted((await priya.api.getNetwork()).map((c) => c.id)) === agrim.id, "Priya's network is Agrim only");

// 6. The sign-in, once.
const asked = new Date(inbox[0].asked_at ?? Date.now());
const closes = new Date(asked.getTime() + REQUEST_DAYS * 24 * 60 * 60_000);
console.log(`Review world ready on the ${target.label} (${target.url}):`);
console.log(`  ${agrim.email.padEnd(28)} the reviewer's login: Sam and Priya connected, Sam's request in Inbox`);
console.log(`  ${sam.email.padEnd(28)} asked Agrim (tags: ${ASK_TAGS.join(', ')}); not connected to Priya`);
console.log(`  ${priya.email.padEnd(28)} Agrim's contact; the match for Sam's request`);
console.log(`  Password for all three: ${password}`);
console.log('  It is shown only here and stored nowhere; the next run makes a new one.');
console.log(`  Sam's request reads as waiting until ${closes.toISOString()}, then as closed. Run again before a review after that.`);
process.exit(0);
