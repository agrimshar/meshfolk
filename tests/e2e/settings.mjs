// You and your settings, end to end: three real accounts in real browsers against the local stack.
//
//   node tests/e2e/settings.mjs [--base=http://localhost:8081] [--out=<dir>] [--only=card,switches,…]
//
// A browser has no notifications and no Face ID. `window.__meshfolkDevice` (src/dev/device/stubs.ts,
// development builds only) stands in for both, set before the app loads, so everything of ours runs:
// when we ask, what the server is told, what a tap opens, when the app locks.
//
// card       After the first connection, and not over its popup: "Hear when you are needed". Yes
//            stores this phone's address with the sign-in; "Not now" is not asked again, and Settings
//            keeps the way in.
// tap        A tap on a notification opens its chat, or Inbox on Requests, never under an open popup;
//            no banner for the chat in front.
// profile    Your profile holds what is about me and one row for the rest. A tag that goes is said, and the
//            keyboard's focus stays among the tags.
// switches   Each switch and "Take a break" (a week, a day I pick, the end) reach the server; one that
//            fails goes back and says so; two in a row on a slow line stay where they were put.
// calm       Permission off: one row that opens the phone's settings. No phone: no switches and no lock, a
//            line that says so, and no word of notifications on the way in.
// ai         The AI helper: on, off, and what the page says.
// download   The page and the file hold my own words; offline it says so.
// lock       App lock: only a phone that says yes turns it on; locked after a restart, nothing shows
//            behind it, no popup over it, Unlock, Sign out. Locked, nobody uses the app from outside
//            it: Scan opened by a link starts no camera and connects with nobody, and a chat opened by
//            a notification stays unread. Both go on after Unlock.
// help       "Copy details for support" copies the release and the last errors, and no name.
// report     Report with a reason and a block; Blocked people, unblock, nobody.
// name       First name: a missing one, one the filter stops, a new one. A group chat that somebody else
//            has open shows it within the minute, in its line and its header; the 4th change is told.
// password   A wrong one, the same one, a new one: this phone stays in and keeps its address, the
//            other browser is out.
// signout    Sign out takes the address and every name away, and asks first while something is unsent;
//            so does Sign out everywhere, in both browsers.
// suspended  One plain screen in place of the app; the rules stay open; deleting works.
// look       390x844 and 320x568, light and dark, and 200% text; nothing sticks out sideways.
//
// Prints one line per check, saves screenshots and results.json into --out, exits 1 when a check
// failed. Needs the app at --base (`npm run web`), the local Supabase stack and Chromium.
import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright';

import { call, session } from './lib/asks.mjs';
import { fakeCameraArgs, writeY4m } from './lib/camera.mjs';
import { localDbUrl, parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { sendMessage, signIn, videoOn } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const only = args.only ? String(args.only).split(',') : null;
const R = createReport(path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-settings-${Date.now().toString(36)}`))));
const env = readEnv();
const PASSWORD = 'meshfolk-dev';
const seed = (world, mode) => execSync(`npm --prefix tests/backend run seed -- --world=${world} ${mode}`, { cwd: repoRoot, stdio: 'pipe' });

const pg = createRequire(path.join(repoRoot, 'tests/backend/package.json'))('pg');
const QR = createRequire(path.join(repoRoot, 'package.json'))('qrcode');
const db = new pg.Client({ connectionString: localDbUrl() ?? 'postgresql://postgres:postgres@127.0.0.1:55322/postgres' });
await db.connect();
const sql = async (text, values = []) => (await db.query(text, values)).rows;
const idOf = async (email) => (await sql('select id from auth.users where email = $1', [email]))[0]?.id;
const tokensOf = async (email) =>
  sql('select t.token, t.session_id from private.push_tokens t join auth.users u on u.id = t.user_id where u.email = $1', [email]);

const browser = await chromium.launch();
const people = [];
/** @param device { push?, lock? }: src/dev/device/stubs.ts. Kept over a reload, as a phone keeps it. */
async function open(name, world, { device, signedIn = true, ...options } = {}) {
  const p = await new Person({ browser, base, env, name, email: `${world}.${name.toLowerCase()}@meshfolk.test`, password: PASSWORD, ...options }).open();
  people.push(p);
  if (device) {
    await p.ctx.addInitScript((d) => {
      if (location.protocol === 'about:') return;
      const kept = sessionStorage.getItem('device');
      window.__meshfolkDevice = kept ? JSON.parse(kept) : d;
      window.addEventListener('pagehide', () => sessionStorage.setItem('device', JSON.stringify(window.__meshfolkDevice)));
    }, device);
  }
  if (signedIn) {
    await signIn(p);
    expect(await waitFor(() => p.path() === '/network', { timeout: 30000 }), `${name} did not reach Network`);
  }
  return p;
}
const phone = (token, permission = 'granted', more = {}) => ({ push: { permission, answer: 'granted', token: `ExponentPushToken[${token}]` }, lock: { method: 'face', opens: true }, ...more });
const device = (p, fn, arg) => p.page.evaluate(new Function('arg', `return (${fn})(window.__meshfolkDevice, arg)`), arg);
const settings = (p) => p.goto('/settings', { ready: () => p.seen('Privacy and data') });
const row = (p, name) => p.page.getByRole('button', { name }).filter({ visible: true });
const toggle = (p, name) => p.page.getByRole('switch', { name }).filter({ visible: true });
const alert = (p) => p.page.getByRole('alert').filter({ visible: true }).allInnerTexts();
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const settled = async (p) => expect(await waitFor(async () => (await p.dialogs()) === 0, { timeout: 5000 }), 'the popup stays');
const part = async (name, fn) => {
  if (only && !only.some((o) => name.startsWith(o))) return;
  if (!(await R.check(name, fn))) for (const p of people) await R.shot(p.page, `failed-${p.label}`);
};

// ── Our question ────────────────────────────────────────────────────────────────────────────
await part('card: after the first connection, not over its popup; yes stores the address', async () => {
  seed('setcard', '');
  const agrim = await open('Agrim', 'setcard', { device: phone('setcard_agrim_0001', 'ask') });
  const sam = await open('Sam', 'setcard', { device: phone('setcard_sam_000001', 'ask') });
  expect((await tokensOf(agrim.email)).length === 0, 'stored before anyone was asked');
  expect(!(await agrim.seen('Hear when you are needed')), 'asked before there is a reason');
  await agrim.goto('/meet');
  await sleep(1500);
  const token = await call(env, { token: (await agrim.session()).accessToken }, 'create_qr_token');
  await call(env, { token: (await sam.session()).accessToken }, 'redeem_qr_token', { p_token: token.token });
  expect(await agrim.waitSeen("You're connected", 20000, { exact: false }), 'no connected popup');
  await sleep(1500);
  await R.shot(agrim.page, 'card-connected');
  expect(!(await agrim.seen('Hear when you are needed')), 'our question stands over the connection');
  await agrim.page.keyboard.press('Escape');
  await agrim.goto('/network');
  // The reload forgot it; the next one is asked for again by a new ask or connection, so this
  // person is asked by an ask below. Sam's phone kept running.
  if (!(await sam.waitSeen('Hear when you are needed', 3000))) {
    await sam.page.keyboard.press('Escape');
    expect(await sam.waitSeen('Hear when you are needed', 8000), 'Sam is not asked');
  }
  await R.shot(sam.page, 'card');
  await sam.tap(sam.button('Turn on notifications'), 'Turn on notifications');
  const stored = await waitFor(async () => (await tokensOf(sam.email))[0], { timeout: 10000 });
  expect(stored?.token === 'ExponentPushToken[setcard_sam_000001]', `stored: ${JSON.stringify(stored)}`);
  await sam.goto('/network');
  await sleep(2500);
  expect(!(await sam.seen('Hear when you are needed')), 'asked twice');
  const zone = (await sql('select time_zone from public.profiles p join auth.users u on u.id = p.id where u.email = $1', [sam.email]).catch(() => [{}]))[0];
  await agrim.close();
  await sam.close();
  return `time zone on the server: ${JSON.stringify(zone)}`;
});

await part('card: "Not now" is kept; Settings has the way in', async () => {
  seed('setcard', '');
  const agrim = await open('Agrim', 'setcard', { device: phone('setcard_agrim_0001', 'ask') });
  const sam = await session(env, 'setcard.sam@meshfolk.test', PASSWORD);
  const token = await call(env, sam, 'create_qr_token');
  await agrim.tap(agrim.role('tab', /^Meet/, { exact: false }), 'Meet');
  await call(env, { token: (await agrim.session()).accessToken }, 'redeem_qr_token', { p_token: token.token });
  expect(await agrim.waitSeen("You're connected", 20000, { exact: false }), 'no connected popup');
  await agrim.page.keyboard.press('Escape');
  expect(await agrim.waitSeen('Hear when you are needed', 8000), 'not asked');
  await agrim.tap(agrim.button('Not now'), 'Not now');
  await settled(agrim);
  await settings(agrim);
  await R.shot(agrim.page, 'settings-ask');
  expect((await tokensOf(agrim.email)).length === 0, 'stored after a no');
  await agrim.tap(row(agrim, /^Turn on notifications/), 'Turn on notifications');
  expect(await waitFor(async () => (await toggle(agrim, /^Introductions/).count()) === 1), 'no switches after the yes');
  expect(await waitFor(async () => (await tokensOf(agrim.email)).length === 1), 'not stored after the yes');
  await agrim.close();
});

// ── One person with a phone, one with a plain browser ───────────────────────────────────────
seed('settings', '--demo=accepted');
const agrim = await open('Agrim', 'settings', { device: phone('settings_agrim_001') });
const page = agrim.page;
const mine = async () => (await agrim.rpc('get_notification_settings')).body;
const chats = (await agrim.rpc('get_chats')).body;
const group = chats.find((c) => c.kind === 'group') ?? chats[0];

await part('tap: opens its chat, then Requests; no banner for the chat in front', async () => {
  expect(await waitFor(async () => (await tokensOf(agrim.email)).length === 1), 'the phone is not registered after the sign-in');
  await agrim.goto('/network', { ready: () => agrim.seen('Network') });
  await waitFor(() => device(agrim, '(d) => Boolean(d.push.tap)'));
  await device(agrim, "(d, path) => d.push.tap({ kind: 'message', path })", `/chat/${group.id}`);
  expect(await waitFor(() => agrim.path() === `/chat/${group.id}`), `at ${agrim.path()}`);
  await sleep(800);
  const [here, there] = [
    await device(agrim, "(d, path) => d.push.arrives({ kind: 'message', path })", `/chat/${group.id}`),
    await device(agrim, "(d) => d.push.arrives({ kind: 'intro_request', path: '/inbox' })"),
  ];
  expect(here === false && there === true, `banner here ${here}, elsewhere ${there}`);
  await device(agrim, "(d) => d.push.tap({ kind: 'link_ask', path: '/inbox' })");
  expect(await waitFor(() => agrim.path() === '/inbox'), `at ${agrim.path()}`);
  // The screen takes the segment out of the address once it has it.
  expect(await agrim.waitSeen('Past requests'), 'not on Requests');
  await device(agrim, "(d) => d.push.tap({ kind: 'message', path: 'https://example.com/' })");
  await sleep(700);
  expect(agrim.path() === '/inbox', 'a path that is not ours was opened');
});

await part('tap: a popup leaves with its screen, and is back with its draft', async () => {
  await settings(agrim);
  await agrim.tap(row(agrim, 'Change password'), 'Change password');
  await page.getByLabel('New password', { exact: true }).fill('half a password');
  await device(agrim, "(d, path) => d.push.tap({ kind: 'message', path })", `/chat/${group.id}`);
  expect(await waitFor(() => agrim.path() === `/chat/${group.id}`), `at ${agrim.path()}`);
  await settled(agrim);
  await page.goBack();
  expect(await waitFor(async () => (await agrim.dialogs()) === 1), 'the popup is not back');
  expect((await page.getByLabel('New password', { exact: true }).inputValue()) === 'half a password', 'the draft is gone');
  await agrim.closePopups();
  expect((await agrim.dialogs()) === 0 && agrim.path() === '/settings', `at ${agrim.path()}`);
});

await part('profile: about me, and one row for the rest', async () => {
  await agrim.goto('/profile', { ready: () => agrim.seen('Your tags') });
  await R.shot(page, 'profile');
  expect(await agrim.seen('Notifications, privacy, account'), 'the row does not say what is behind it');
  const { tags } = (await agrim.rpc('get_my_profile')).body;
  const chips = page.getByRole('button', { name: /^Remove / }).filter({ visible: true });
  const [first, second] = await chips.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
  await chips.first().focus();
  await page.keyboard.press('Enter');
  expect(await waitFor(async () => (await chips.first().getAttribute('aria-label')) === second), `${first} is still there`);
  const focused = await page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
  expect(focused === second, `the focus is on ${focused}`);
  const said = await page.getByRole('status').allInnerTexts();
  expect(said.includes(`${first.replace('Remove ', '')} removed`), `said: ${said}`);
  expect(await waitFor(async () => (await agrim.rpc('get_my_profile')).body.tags.length === tags.length - 1), 'the server was not told');
  await agrim.rpc('update_profile', { p_tags: tags });
  for (const gone of ['Sign out', 'Delete account', 'Appearance', 'Replay tour']) expect(!(await agrim.seen(gone)), `"${gone}" is still here`);
  await agrim.tap(row(agrim, /^Settings/), 'Settings');
  expect(await waitFor(() => agrim.path() === '/settings'), `at ${agrim.path()}`);
  const titles = await page.getByRole('heading', { level: 2 }).filter({ visible: true }).allInnerTexts();
  const wanted = ['Notifications', 'Privacy and data', 'Appearance', 'Account', 'About'];
  expect(wanted.every((t, i) => titles.filter((x) => wanted.includes(x))[i] === t), titles.join(' | '));
  await agrim.tap(agrim.button('Back'), 'Back');
  expect(await waitFor(() => agrim.path() === '/profile'), 'Back does not go to Your profile');
});

await part('switches: each reaches the server; a failed one goes back', async () => {
  await settings(agrim);
  await R.shot(page, 'settings');
  await toggle(agrim, /^Messages/).click();
  expect(await waitFor(async () => (await mine()).messages === false), JSON.stringify(await mine()));
  await agrim.goto('/settings', { ready: async () => (await toggle(agrim, /^Messages/).getAttribute('aria-checked')) === 'false' });
  await page.route('**/rpc/set_notification_settings', (r) => r.fulfill({ status: 500, body: '{"message":"boom"}' }));
  await toggle(agrim, /^Reminders/).click();
  expect(await waitFor(async () => (await alert(agrim)).length > 0), 'no line after the failure');
  expect((await toggle(agrim, /^Reminders/).getAttribute('aria-checked')) === 'true', 'the switch stays off');
  const said = (await alert(agrim)).join(' ');
  await R.shot(page, 'switch-failed');
  await page.unroute('**/rpc/set_notification_settings');
  await toggle(agrim, /^Messages/).click();
  expect(await waitFor(async () => (await mine()).messages === true), 'not on again');
  return said;
});

await part('switches: two in a row on a slow line stay where they were put', async () => {
  await settings(agrim);
  await page.route('**/rpc/set_notification_settings', async (r) => {
    await sleep(700);
    await r.continue();
  });
  const shown = async () => (await Promise.all([/^Messages/, /^Reminders/].map((name) => toggle(agrim, name).getAttribute('aria-checked')))).join();
  const flip = async () => {
    await toggle(agrim, /^Messages/).click();
    await toggle(agrim, /^Reminders/).click();
  };
  await flip();
  await sleep(100);
  const seen = new Set();
  for (let i = 0; i < 40; i += 1) {
    seen.add(await shown());
    await sleep(50);
  }
  expect([...seen].join(' ') === 'false,false', `the switches went through ${[...seen].join(' ')}`);
  const now = await mine();
  expect(now.messages === false && now.reminders === false, JSON.stringify(now));
  await page.unroute('**/rpc/set_notification_settings');
  await flip();
  expect(await waitFor(async () => { const s = await mine(); return s.messages && s.reminders; }), 'not on again');
});

await part('switches: Take a break, for a week, until a day I pick, and its end', async () => {
  await settings(agrim);
  await agrim.tap(row(agrim, /^Take a break/), 'Take a break');
  await agrim.waitSeen('How long?', 1000);
  await agrim.tap(agrim.role('radio', /^A week/, { exact: false }), 'A week');
  await sleep(400);
  await R.shot(page, 'break');
  await agrim.tap(agrim.button('Start the break'), 'Start the break');
  await settled(agrim);
  const days = (new Date((await mine()).paused_until) - Date.now()) / 864e5;
  expect(days > 6.9 && days < 7.1, `paused for ${days} days`);
  expect((await row(agrim, /^Take a break\. Quiet until /).count()) === 1, 'the row does not say until when');
  await agrim.tap(row(agrim, /^Take a break/), 'Take a break');
  await sleep(500);
  await R.shot(page, 'break-on');
  await agrim.tap(agrim.button('End the break'), 'End the break');
  await settled(agrim);
  expect((await mine()).paused_until === null, 'still paused');
  await agrim.tap(row(agrim, /^Take a break/), 'Take a break');
  await agrim.tap(agrim.role('radio', 'Until a day I pick', { exact: false }), 'Until a day I pick');
  expect(await agrim.button('Start the break').isDisabled(), 'it starts without a day');
  await sleep(400);
  await R.shot(page, 'break-calendar');
  const next = page.getByRole('button', { name: /next month/i }).filter({ visible: true });
  await agrim.tap(next, 'Next month');
  await agrim.tap(page.getByRole('dialog').getByRole('gridcell', { name: /\b15\b/ }).filter({ visible: true }), 'the 15th');
  expect((await agrim.role('radio', /^Until a day I pick\. Until 8:00 AM \w+ 15/, { exact: false }).count()) === 1, 'the choice does not say when it ends');
  await R.shot(page, 'break-picked');
  await agrim.tap(agrim.button('Start the break'), 'Start the break');
  await settled(agrim);
  const until = new Date((await mine()).paused_until);
  expect(until.getDate() === 15, `until ${until.toISOString()}`);
  await call(env, { token: (await agrim.session()).accessToken }, 'set_notification_settings', { p_settings: { paused_until: null } });
  return until.toISOString();
});

await part('calm: permission off; and a browser that has neither', async () => {
  const sam = await open('Sam', 'settings', { device: phone('settings_sam_00001', 'blocked') });
  await settings(sam);
  await R.shot(sam.page, 'settings-blocked');
  expect((await toggle(sam, /^Messages/).count()) === 0, 'switches while nothing can arrive');
  await sam.tap(row(sam, /^Notifications are off/), 'Notifications are off');
  expect((await device(sam, '(d) => d.push.settingsOpened')) === 1, "the phone's settings did not open");
  await sam.close();
  const plain = await open('Sam', 'settings');
  await plain.goto('/profile', { ready: () => plain.seen('Your tags') });
  expect(await plain.seen('Privacy, appearance, account'), 'the row promises what the web does not have');
  await settings(plain);
  expect(await plain.seen('Here you only hear when you open meshfolk'), 'nothing says that no notification comes');
  await R.shot(plain.page, 'settings-web');
  expect(!(await plain.seen('Notifications')) && !(await plain.seen('App lock')), 'the web shows what it cannot do');
  await plain.close();
});

await part('ai: on, off, and what is sent', async () => {
  await settings(agrim);
  await agrim.tap(row(agrim, /^AI helper/), 'AI helper');
  expect(await agrim.waitSeen('What is sent'), 'no page');
  const on = async () => (await agrim.rpc('get_my_profile')).body.ai_enabled === true;
  const before = await on();
  await toggle(agrim, 'Use the AI helper').click();
  expect(await waitFor(async () => (await on()) === !before), 'the server was not told');
  await toggle(agrim, 'Use the AI helper').click();
  expect(await waitFor(async () => (await on()) === before), 'the server was not told of the way back');
  await R.shot(page, 'ai');
  await agrim.tap(agrim.button('Read the Privacy Policy'), 'Read the Privacy Policy');
  expect(await waitFor(() => agrim.path() === '/privacy'), `at ${agrim.path()}`);
});

await part('help: the details for support, and no name in them', async () => {
  const ctx = await browser.newContext({ storageState: await agrim.ctx.storageState(), permissions: ['clipboard-read', 'clipboard-write'], viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  await p.goto(`${base}/help`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  const copy = p.getByRole('button', { name: 'Copy details for support' });
  await copy.click({ timeout: 40000 });
  await p.getByText('Copied.', { exact: true }).filter({ visible: true }).waitFor();
  const text = await p.evaluate(() => navigator.clipboard.readText());
  expect(/^meshfolk \S+\n./.test(text) && !/agrim|sam/i.test(text), text);
  await R.shot(p, 'help-copied');
  await ctx.close();
  return text.split('\n').slice(0, 2).join(' | ');
});

await part('download: the page and the file hold my words; offline it says so', async () => {
  // Five a day for each person: an earlier run today must not count.
  await sql('delete from private.export_calls where user_id = $1', [await idOf(agrim.email)]);
  await settings(agrim);
  await agrim.tap(row(agrim, 'Download my data'), 'Download my data');
  await agrim.ctx.setOffline(true);
  await agrim.tap(agrim.button('Get my data'), 'Get my data');
  expect(await waitFor(async () => (await alert(agrim)).some((t) => /offline/.test(t))), `said: ${await alert(agrim)}`);
  await agrim.ctx.setOffline(false);
  await agrim.tap(agrim.button('Get my data'), 'Get my data');
  expect(await agrim.waitSeen('Your data is ready'), 'not ready');
  await sleep(400);
  await R.shot(page, 'download-ready');
  const save = async (label) => {
    const [file] = await Promise.all([page.waitForEvent('download'), agrim.tap(agrim.button(label), label)]);
    return { name: file.suggestedFilename(), text: readFileSync(await file.path(), 'utf8') };
  };
  const html = await save('Save a page to read');
  const json = await save('Save a file for other apps');
  const data = JSON.parse(json.text);
  expect(/^meshfolk-data-\d{4}-\d\d-\d\d\.html$/.test(html.name) && json.name.endsWith('.json'), `${html.name} ${json.name}`);
  expect(html.text.includes('honest feedback on hackathon projects'), 'my sentence is not on the page');
  for (const title of ['People you introduced', 'Introductions offered to you']) expect(html.text.includes(`<h2>${title}</h2>`), `no "${title}"`);
  expect(data.profile.first_name === 'Agrim', 'the file is not mine');
  const read = await agrim.ctx.newPage();
  await read.setContent(html.text);
  await R.shot(read, 'download-page');
  expect((await wide(read)) <= 0, 'the page is wider than a phone');
  await read.close();
  await agrim.closePopups();
});

await part('lock: only a yes of the phone turns it on; locked after a restart; Unlock', async () => {
  await settings(agrim);
  const lock = toggle(agrim, /^App lock/);
  await device(agrim, '(d) => { d.lock.opens = false; }');
  await lock.click();
  await sleep(600);
  expect((await lock.getAttribute('aria-checked')) === 'false', 'on without a yes');
  expect(!(await device(agrim, '(d) => d.lock.hidden')), 'no screenshots while it is off');
  await device(agrim, '(d) => { d.lock.opens = true; }');
  await lock.click();
  expect(await waitFor(async () => (await lock.getAttribute('aria-checked')) === 'true'), 'not on after a yes');
  expect(await waitFor(() => device(agrim, '(d) => d.lock.hidden === true')), 'the app switcher still shows the app');
  expect(await agrim.seen('Screenshots are off while it is on.', { exact: false }), 'no word about screenshots');
  await device(agrim, '(d) => { d.lock.opens = false; }');
  await agrim.goto('/settings', { ready: () => agrim.seen('meshfolk is locked') });
  await sleep(800);
  await R.shot(page, 'locked');
  // Wherever a finger lands, it lands on the lock.
  const through = await page.evaluate(() => {
    const cover = [...document.querySelectorAll('[aria-modal="true"]')].at(-1);
    let n = 0;
    for (let x = 5; x < innerWidth; x += 20) for (let y = 5; y < innerHeight; y += 20) if (!cover?.contains(document.elementFromPoint(x, y))) n += 1;
    return n;
  });
  expect(through === 0, `${through} points of the app behind can be touched`);
  await agrim.tap(agrim.button('Unlock'), 'Unlock');
  await sleep(500);
  expect(await agrim.seen('meshfolk is locked'), 'open after a no');
  await device(agrim, '(d) => { d.lock.opens = true; }');
  await agrim.tap(agrim.button('Unlock'), 'Unlock');
  expect(await agrim.waitGone('meshfolk is locked'), 'still locked after a yes');
  await agrim.waitSeen('Privacy and data');
  await toggle(agrim, /^App lock/).click();
  expect(await waitFor(async () => (await toggle(agrim, /^App lock/).getAttribute('aria-checked')) === 'false'), 'not off');
  expect(await waitFor(() => device(agrim, '(d) => d.lock.hidden === false')), 'screenshots stay off');
});

await part('lock: locked, no camera, no connection, nothing read; all of it after Unlock', async () => {
  const world = 'setlock';
  seed(world, '');
  const [me, sam, priya] = await Promise.all(['agrim', 'sam', 'priya'].map((name) => session(env, `${world}.${name}@meshfolk.test`, PASSWORD)));
  const code = async (owner) => (await call(env, owner, 'create_qr_token')).token;
  await call(env, me, 'redeem_qr_token', { p_token: await code(sam) });
  // Only a browser with a camera can show that it stays off, and that it would have connected.
  const camFile = path.join(R.out, 'lock-camera.y4m');
  writeY4m(camFile, null);
  const withCamera = await chromium.launch({ channel: 'chromium', args: fakeCameraArgs(camFile) });
  try {
    const p = await open('Agrim', world, { browser: withCamera, camera: true, device: phone('setlock_agrim_001') });
    await settings(p);
    await toggle(p, /^App lock/).click();
    expect(await waitFor(async () => (await toggle(p, /^App lock/).getAttribute('aria-checked')) === 'true'), 'not on');
    await device(p, '(d) => { d.lock.opens = false; }');
    await p.ctx.addInitScript(() => {
      window.__cameras = 0;
      const media = navigator.mediaDevices;
      const start = media?.getUserMedia.bind(media);
      if (start) media.getUserMedia = (...a) => ((window.__cameras += 1), start(...a));
    });
    const people = async () => (await call(env, me, 'get_network')).map((c) => c.first_name);

    writeY4m(camFile, await QR.toBuffer(`${base}/c/${await code(priya)}`, { width: 360, margin: 2 }));
    await p.goto('/meet/scan', { ready: () => p.seen('meshfolk is locked') });
    await sleep(6000);
    const cameras = await p.page.evaluate(() => window.__cameras);
    expect(!(await videoOn(p)) && cameras === 0, `the camera started ${cameras} times behind the lock`);
    expect(!(await people()).includes('Priya'), 'connected with a code behind the lock');
    await R.shot(p.page, 'locked-scan');
    await device(p, '(d) => { d.lock.opens = true; }');
    await p.tap(p.button('Unlock'), 'Unlock');
    expect(await p.waitGone('meshfolk is locked'), 'still locked');
    expect(await waitFor(async () => (await people()).includes('Priya'), { timeout: 20000 }), 'the camera does not scan after Unlock');
    writeY4m(camFile, null);

    const chat = await call(env, sam, 'open_direct_chat', { p_contact: me.userId });
    await sql('insert into public.messages (conversation_id, sender_id, body) values ($1, $2, $3)', [chat, sam.userId, 'Are you there?']);
    const unread = async () => (await call(env, me, 'get_chats')).find((c) => c.id === chat)?.unread;
    expect((await unread()) === true, 'the message is not new');
    await device(p, '(d) => { d.lock.opens = false; }');
    await p.goto(`/chat/${chat}`, { ready: () => p.seen('meshfolk is locked') });
    await sleep(4000);
    expect((await unread()) === true, 'marked read behind the lock');
    const banner = () => device(p, "(d, path) => d.push.arrives({ kind: 'message', path })", `/chat/${chat}`);
    expect((await banner()) === true, 'no banner for the chat behind the lock');
    await device(p, '(d) => { d.lock.opens = true; }');
    await p.tap(p.button('Unlock'), 'Unlock');
    expect(await waitFor(async () => (await unread()) === false, { timeout: 8000 }), 'not read after Unlock');
    expect((await banner()) === false, 'a banner for the chat in front');
    await p.close();
  } finally {
    await withCamera.close();
  }
});

await part('report: a reason, what happens next, a block; then Blocked people', async () => {
  const net = (await agrim.rpc('get_network')).body;
  const kai = net.find((c) => c.first_name === 'Kai') ?? net.find((c) => !['Sam', 'Priya'].includes(c.first_name));
  const name = kai.first_name;
  await agrim.goto(`/person/${kai.id}`, { ready: async () => (await agrim.button('More').count()) > 0 });
  await agrim.tap(agrim.button('More'), 'More');
  await agrim.tap(row(agrim, new RegExp(`^Report ${name}`)), 'Report');
  expect(await agrim.waitSeen('What is wrong?'), 'no form');
  await agrim.tap(agrim.role('radio', 'Threats or violence'), 'Threats or violence');
  expect(await agrim.waitSeen('call your local emergency number first', 3000, { exact: false }), 'no word about help');
  await sleep(400);
  await R.shot(page, 'report');
  await agrim.tap(agrim.button('Send report'), 'Send report');
  expect(await agrim.waitSeen('Report sent'), 'not sent');
  await sleep(400);
  await R.shot(page, 'report-sent');
  expect(await agrim.seen(`You've also blocked ${name}.`), 'no word about the block');
  await agrim.tap(agrim.button('Done'), 'Done');
  const [stored] = await sql('select reason from public.reports where reporter_id = $1 and reported_id = $2 order by id desc limit 1', [await idOf(agrim.email), kai.id]);
  expect(stored?.reason === 'threats', JSON.stringify(stored));
  await settings(agrim);
  await agrim.tap(row(agrim, 'Blocked people, 1'), 'Blocked people');
  expect(await waitFor(async () => (await agrim.button(`Unblock ${name}`).count()) === 1), 'not in the list');
  await R.shot(page, 'blocked');
  await agrim.tap(agrim.button(`Unblock ${name}`), 'Unblock');
  expect(await agrim.waitSeen('Nobody blocked'), 'still there');
  await sleep(400);
  await R.shot(page, 'blocked-nobody');
  await agrim.tap(agrim.button('Back to Settings'), 'Back');
  expect(await waitFor(() => agrim.path() === '/settings'), `at ${agrim.path()}`);
  // Blocked a moment before the app closed, or on another phone: the saved list is a few seconds
  // old and says "nobody".
  await sleep(1500);
  await agrim.rpc('block_user', { p_user: kai.id });
  await settings(agrim);
  const counted = await waitFor(async () => (await row(agrim, 'Blocked people, 1').count()) === 1, { timeout: 8000 });
  await agrim.rpc('unblock_user', { p_user: kai.id });
  expect(counted, 'the count is the one from before the reload');
});

const NEW = 'a-new-one-for-me';
await part('name: a new one, also in a chat somebody has open; the 4th change is told', async () => {
  const sam = await open('Sam', 'settings');
  const line = (name) => `${name} introduced you. Everyone here can see this chat.`;
  const save = async (name) => {
    await sam.fill('First name', name);
    await sam.tap(sam.button('Save name'), 'Save name');
  };
  const change = async (name) => {
    await sam.tap(row(sam, /^First name/), 'First name');
    await save(name);
  };
  try {
    await agrim.goto(`/chat/${group.id}`, { ready: () => agrim.seen(line('Sam')) });
    await settings(sam);
    await change('  ');
    expect(await sam.waitSeen('Type your first name.', 3000), 'a missing name is not said');
    await save('evil.com');
    expect(await sam.waitSeen('Please change the wording and try again.', 8000), `the filter: ${await alert(sam)}`);
    await R.shot(sam.page, 'name-refused');
    await save('  Samira ');
    expect(await sam.waitSeen('Name changed.', 8000), `said: ${await alert(sam)}`);
    await settled(sam);
    expect((await row(sam, 'First name, Samira').count()) === 1, 'the row holds the old name');
    const started = Date.now();
    expect(await agrim.waitSeen(line('Samira'), 75000), "the other person's open chat still has the old name");
    const seconds = Math.round((Date.now() - started) / 1000);
    expect(await agrim.waitSeen('Intro by Samira', 5000, { exact: false }), 'the header still has the old name');
    await R.shot(page, 'name-chat');
    // The same name again costs nothing.
    await change('Samira');
    await settled(sam);
    for (const name of ['Samuel', 'Sam']) {
      await change(name);
      await settled(sam);
    }
    await change('Sami');
    expect(await sam.waitSeen('You changed your name 3 times in the last 30 days. You can again 30 days after the first of them.', 8000), `the 4th: ${await alert(sam)}`);
    await R.shot(sam.page, 'name-limit');
    await sam.page.keyboard.press('Escape');
    await settled(sam);
    expect((await sam.rpc('get_my_profile')).body.first_name === 'Sam', 'the 4th change went through');
    return `the other phone showed it after ${seconds} s`;
  } finally {
    await sql("delete from private.name_changes n using auth.users u where u.id = n.user_id and u.email = $1", [sam.email]);
    await sam.close();
  }
});

await part('password: a wrong one, the same one, a new one; the other browser is out', async () => {
  const other = await open('Agrim', 'settings');
  const [before] = await tokensOf(agrim.email);
  await settings(agrim);
  await agrim.tap(row(agrim, 'Change password'), 'Change password');
  const change = async (current, next) => {
    await agrim.fill('Current password', current);
    await agrim.fill('New password', next);
    await agrim.tap(agrim.button('Save password'), 'Save password');
  };
  await change('not-my-password', NEW);
  expect(await agrim.waitSeen("That isn't your current password", 8000, { exact: false }), 'a wrong password is not said');
  await R.shot(page, 'password-wrong');
  await change(PASSWORD, PASSWORD);
  expect(await agrim.waitSeen('That is the password you have now.', 8000), `the same one: ${await alert(agrim)}`);
  await change(PASSWORD, NEW);
  expect(await agrim.waitSeen('Password changed.', 10000), `said: ${await alert(agrim)}`);
  expect(agrim.path() === '/settings', `at ${agrim.path()}`);
  expect(await waitFor(async () => (await tokensOf(agrim.email))[0]?.session_id !== before?.session_id && (await tokensOf(agrim.email)).length === 1), 'the phone lost its address');
  const live = (await agrim.session()).accessToken;
  expect((await call(env, { token: live }, 'get_my_profile')).first_name === 'Agrim', 'this phone is out');
  await session(env, agrim.email, NEW);
  await other.goto('/network');
  expect(await waitFor(() => other.path() === '/sign-in', { timeout: 30000 }), `the other browser is at ${other.path()}`);
  await other.close();
  // Back to the password of every seed.
  await settings(agrim);
  await agrim.tap(row(agrim, 'Change password'), 'Change password');
  await change(NEW, PASSWORD);
  expect(await agrim.waitSeen('Password changed.', 10000), `said: ${await alert(agrim)}`);
});

await part('signout: here, then everywhere', async () => {
  const left = () => page.evaluate(() => Object.keys(localStorage).filter((k) => k.includes('last-notification') || /auth-token$/.test(k)));
  await settings(agrim);
  expect((await left()).length === 2, `before: ${await left()}`);

  // Something unsent: it asks first, and says what goes.
  await device(agrim, "(d, path) => d.push.tap({ kind: 'message', path })", `/chat/${group.id}`);
  expect(await waitFor(async () => (await agrim.role('textbox', 'Message').count()) === 1), 'no place to write');
  await agrim.ctx.setOffline(true);
  await sendMessage(agrim, 'Written on a train');
  expect(await agrim.waitSeen('Written on a train'), 'the message does not show');
  await page.goBack();
  await agrim.tap(row(agrim, 'Sign out'), 'Sign out');
  expect(await agrim.waitSeen('Sign out now?'), 'it does not ask');
  await sleep(400);
  await R.shot(page, 'signout-unsent');
  await agrim.tap(agrim.button('Stay signed in'), 'Stay signed in');
  await settled(agrim);
  await agrim.ctx.setOffline(false);
  expect(await waitFor(async () => (await sql('select 1 from public.messages where body = $1 and conversation_id = $2', ['Written on a train', group.id])).length === 1, { timeout: 20000 }), 'the message did not go out');
  await sleep(500);

  await agrim.tap(row(agrim, 'Sign out'), 'Sign out');
  expect(await waitFor(() => agrim.path() === '/sign-in'), `at ${agrim.path()}`);
  expect(await waitFor(async () => (await tokensOf(agrim.email)).length === 0), 'the address stays');
  expect((await device(agrim, '(d) => d.push.forgotten')) >= 1, 'the phone was not told');
  expect(await waitFor(async () => (await left()).length === 0), `left behind: ${await left()}`);
  const names = await page.evaluate(() => ['Agrim', 'Priya', 'Sam', 'Kai'].filter((n) => (JSON.stringify(localStorage) + document.body.innerText).includes(n)));
  expect(names.length === 0, `still on this device: ${names}`);

  await signIn(agrim);
  expect(await waitFor(async () => (await tokensOf(agrim.email)).length === 1), 'no address after signing in again');
  const other = await open('Agrim', 'settings');
  await settings(agrim);
  await agrim.tap(row(agrim, 'Sign out everywhere'), 'Sign out everywhere');
  await sleep(400);
  await R.shot(page, 'everywhere');
  await agrim.ctx.setOffline(true);
  await agrim.tap(page.getByRole('dialog').getByRole('button', { name: 'Sign out everywhere' }), 'Sign out everywhere, offline');
  expect(await waitFor(async () => (await alert(agrim)).length > 0), 'nothing said offline');
  expect((await left()).length === 2, 'signed out here only, and said nothing of it');
  await agrim.ctx.setOffline(false);
  await agrim.tap(page.getByRole('dialog').getByRole('button', { name: 'Sign out everywhere' }), 'Sign out everywhere');
  expect(await waitFor(() => agrim.path() === '/sign-in'), `at ${agrim.path()}`);
  expect((await tokensOf(agrim.email)).length === 0, 'an address stays');
  await other.goto('/network');
  expect(await waitFor(() => other.path() === '/sign-in', { timeout: 30000 }), `the other browser is at ${other.path()}`);
  await other.close();
});

await part('suspended: one plain screen, the rules, and deleting', async () => {
  // A run that stopped halfway leaves her suspended, and the seed could not sign her in.
  const left = await idOf('setsusp.priya@meshfolk.test');
  if (left) await db.query('select private.unsuspend_user($1)', [left]);
  seed('setsusp', '--connected');
  const priya = await open('Priya', 'setsusp', { device: phone('setsusp_priya_0001') });
  const id = await idOf(priya.email);
  await db.query("select private.suspend_user($1, 'e2e')", [id]);
  await priya.goto('/inbox');
  expect(await priya.waitSeen('Your account is suspended', 20000), `showing: ${(await priya.bodyText()).slice(0, 200)}`);
  await sleep(500);
  await R.shot(priya.page, 'suspended');
  await priya.goto('/help/rules', { ready: async () => !(await priya.seen('Your account is suspended')) });
  await priya.goto('/network', { ready: () => priya.seen('Your account is suspended') });
  await db.query('select private.unsuspend_user($1)', [id]);
  await priya.goto('/network', { ready: async () => !(await priya.seen('Your account is suspended')) });
  await db.query("select private.suspend_user($1, 'e2e')", [id]);
  // While the app is open: the next thing she does is refused, and the app says why.
  await priya.tap(priya.role('tab', /^Inbox/, { exact: false }), 'Inbox').catch(() => undefined); // It may say so before the tap.
  expect(await priya.waitSeen('Your account is suspended', 75000), 'the open app does not say so');
  await priya.tap(priya.button('Delete account'), 'Delete account');
  await sleep(500);
  await R.shot(priya.page, 'suspended-delete');
  await priya.tap(priya.page.getByRole('dialog').getByRole('button', { name: 'Delete account' }), 'Delete account');
  expect(await waitFor(() => priya.path() === '/sign-in', { timeout: 20000 }), `at ${priya.path()}`);
  expect(!(await idOf(priya.email)), 'the account is still there');
  await priya.close();
});

await part('look: both sizes, both schemes, 200% text', async () => {
  const p0 = await open('Sam', 'settings');
  const state = await p0.ctx.storageState();
  await p0.close();
  for (const [name, w, h, dark, scale] of [
    ['390-light', 390, 844, false, 1],
    ['390-dark', 390, 844, true, 1],
    ['320-light', 320, 568, false, 1],
    ['320-dark', 320, 568, true, 1],
    ['390-200', 390, 844, false, 2],
    ['320-200', 320, 568, false, 2],
  ]) {
    const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: h }, colorScheme: dark ? 'dark' : 'light' });
    await ctx.addInitScript((d) => (window.__meshfolkDevice = d), phone('settings_look_0001'));
    if (scale !== 1) await ctx.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = `${16 * s}px`)), scale);
    const p = await ctx.newPage();
    const shot = async (label) => {
      await sleep(600);
      await R.shot(p, `${name}-${label}`);
      expect((await wide(p)) <= 0, `${name} ${label} sticks out by ${await wide(p)}`);
    };
    const at = async (route, ready) => {
      await p.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await p.getByText(ready, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 40000 });
    };
    await at('/profile', 'Your tags');
    await shot('profile');
    await at('/settings', 'Privacy and data');
    await shot('settings');
    await p.getByText('About', { exact: true }).scrollIntoViewIfNeeded();
    await shot('settings-end');
    for (const [label, name2] of [['delete', 'Delete account'], ['name', /^First name/], ['password', 'Change password'], ['download', 'Download my data'], ['break', /^Take a break/]]) {
      await p.getByRole('button', { name: name2 }).first().click();
      if (label === 'break') await p.getByRole('radio').last().click();
      await shot(label);
      const out = await p.getByRole('dialog').getByRole('button').evaluateAll((bs) => bs.filter((b) => b.getBoundingClientRect().right > innerWidth || b.getBoundingClientRect().left < 0).map((b) => b.innerText));
      expect(out.length === 0, `${name} ${label}: outside the window: ${out}`);
      await p.keyboard.press('Escape');
      await sleep(500);
    }
    await at('/settings/ai', 'What is sent');
    await shot('ai');
    await at('/profile/blocked', 'Nobody blocked');
    await shot('blocked');
    await ctx.close();
  }
});

for (const line of agrim.logs) R.note(line);
await browser.close();
await db.end();
process.exit(R.finish() ? 0 : 1);
