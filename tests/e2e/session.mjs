// Staying signed in, and what stays on a device, end to end: real accounts in Chromium against the
// local stack. The rules: src/lib/sessionRules.ts.
//
//   node tests/e2e/session.mjs [--base=http://localhost:8081 | --dir=<export>] [--out=<dir>] [--only=away,down,…]
//
// A token lives one hour. To age one, the stored expiry is moved into the past and the server's
// answer to that token becomes what it would be (401, "JWT expired").
//
// away       Over an hour offline, the app closed and opened on the way: it opens at once from the
//            phone, two messages are written, and back online each arrives once, after one new token.
// down       The sign-in service answers 503 for two minutes, then 429: nobody is signed out, nothing
//            is lost, and it goes on by itself. (--down=<seconds>)
// clock      A phone two hours ahead asks for one token, not one with every call; the token of a
//            phone two hours behind is renewed when the server refuses it.
// silent     A request that is never answered: the next message still goes out, the lists still update.
// month      Offline after four weeks: the people someone met are there. After five they are not.
// remote     Signed out everywhere: the open app within a minute, and the closed one at its next
//            start, are signed out with nothing left on the device.
// leftovers  Sign out leaves nothing in localStorage but Appearance, a draft of a screen that was not
//            opened in this run included. The next person sees none of it.
// switch     A private line that is still being retried is never sent for the next person here.
//
// --dir=<export> serves a build of `npm run export:web` first (lib/hosting.mjs): a build loads each
// screen's code with the screen, a development server loads all of it.
// Prints one line per check, saves screenshots and results.json into --out, exits 1 when a check failed.
import { execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright';

import { call, session } from './lib/asks.mjs';
import { localDbUrl, parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { sendMessage, signIn } from './lib/flows.mjs';
import { startHosting } from './lib/hosting.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const args = parseArgs();
const env = readEnv();
const only = args.only ? String(args.only).split(',') : null;
const R = createReport(path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-session-${Date.now().toString(36)}`))));
const hosting = args.dir ? await startHosting({ dir: path.resolve(String(args.dir)) }) : null;
const base = hosting?.base ?? String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const PASSWORD = 'meshfolk-dev';
const WORLD = 'session';
const API = env.supabaseUrl;
const HOUR = 3600;
const seed = () => execSync(`npm --prefix tests/backend run seed -- --world=${WORLD} --demo --many`, { cwd: repoRoot, stdio: 'pipe' });
const mail = (name) => `${WORLD}.${name.toLowerCase()}@meshfolk.test`;

const pg = createRequire(path.join(repoRoot, 'tests/backend/package.json'))('pg');
const db = new pg.Client({ connectionString: localDbUrl() ?? 'postgresql://postgres:postgres@127.0.0.1:55322/postgres' });
await db.connect();
const arrived = async (body) => (await db.query('select id from public.messages where body = $1', [body])).rows.length;

const browser = await chromium.launch();
const people = [];
async function open(name, { signedIn = true, clock = 0 } = {}) {
  const p = await new Person({ browser, base, env, name, email: mail(name), password: PASSWORD, scale: 1 }).open();
  people.push(p);
  if (clock) {
    await p.ctx.addInitScript((off) => {
      const Real = Date;
      const now = Real.now.bind(Real);
      globalThis.Date = class extends Real {
        constructor(...a) {
          if (a.length === 0) super(now() + off);
          else super(...a);
        }
        static now() {
          return now() + off;
        }
      };
    }, clock * 1000);
  }
  // Every call to the server: a token, the app's public key, or nothing.
  p.calls = [];
  p.page.on('request', (r) => {
    if (r.url().startsWith(API) && r.method() !== 'OPTIONS') p.calls.push({ url: r.url().slice(API.length), bearer: r.headers().authorization?.slice(7) ?? null });
  });
  if (signedIn) {
    await signIn(p);
    expect(await waitFor(() => p.path() === '/network', { timeout: 30000 }), `${name} did not reach Network`);
    // The saved copies are written at most once a second.
    await sleep(2000);
  }
  return p;
}
const part = async (name, what, fn) => {
  if (only && !only.includes(name)) return;
  if (!(await R.check(`${name}: ${what}`, fn))) for (const p of people) await R.shot(p.page, `failed-${name}-${p.label}`);
  for (const p of people.splice(0)) await p.close();
};

/** Everything on the device, but Appearance, which is no account data. */
const left = (p) => p.page.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([key]) => key !== 'meshfolk.theme')));
const newTokens = (p) => p.calls.filter((c) => c.url.includes('grant_type=refresh_token')).length;
const withPublicKey = (p) => p.calls.filter((c) => c.bearer === env.anonKey && !c.url.startsWith('/auth/v1/')).map((c) => c.url);
/** The hour is over: by the phone's clock (unless `clock: false`), and for the server. */
async function age(p, { clock = true } = {}) {
  const old = await p.page.evaluate((byClock) => {
    const key = Object.keys(localStorage).find((k) => /^sb-.*-auth-token$/.test(k));
    const stored = JSON.parse(localStorage.getItem(key));
    if (byClock) localStorage.setItem(key, JSON.stringify({ ...stored, expires_at: Math.floor(Date.now() / 1000) - 60 }));
    return stored.access_token;
  }, clock);
  await p.ctx.route(new RegExp(`^${API}/(rest|functions)/v1/`), (route) => {
    if (route.request().headers().authorization !== `Bearer ${old}`) return route.fallback();
    return route.fulfill({
      status: 401,
      headers: { 'access-control-allow-origin': '*' },
      contentType: 'application/json',
      body: '{"code":"PGRST303","details":null,"hint":null,"message":"JWT expired"}',
    });
  });
  return old;
}
/** No network at all for the app; its own files still load, as they would from an installed app. */
async function offline(p) {
  const cut = (route) => route.abort('internetdisconnected');
  await p.ctx.route(`${API}/**`, cut);
  await p.page.evaluate(() => window.dispatchEvent(new Event('offline')));
  return async () => {
    await p.ctx.unroute(`${API}/**`, cut);
    await p.page.evaluate(() => window.dispatchEvent(new Event('online')));
  };
}
const chatWith = async (p, name) => {
  const { body } = await p.rpc('get_chats', {});
  const chat = body.find((c) => c.kind === 'direct' && JSON.stringify(c).includes(`"${name}"`));
  expect(chat, `${p.name} has no chat with ${name}`);
  return `/chat/${chat.id}`;
};
const openChat = (p, address) => p.goto(address, { ready: async () => (await p.role('textbox', 'Message').count()) === 1 });

seed();

await part('away', 'over an hour offline, written twice, each arrives once', async () => {
  const agrim = await open('Agrim');
  const chat = await chatWith(agrim, 'Sam');
  await openChat(agrim, chat);
  await sleep(2500);
  const back = await offline(agrim);
  const [one, two] = ['one', 'two'].map((n) => `Written on the plane, ${n} ${Date.now()}`);
  await sendMessage(agrim, one);
  await age(agrim);
  agrim.calls.length = 0;

  const start = Date.now();
  await openChat(agrim, chat);
  const opened = Date.now() - start;
  expect(await agrim.waitSeen(one), 'the message is not there after a restart');
  await sendMessage(agrim, two);
  await sleep(35000);
  expect(agrim.path() === chat, `at ${agrim.path()}`);
  expect((await agrim.seen(one)) && (await agrim.seen(two)), 'a message is gone');
  await R.shot(agrim.page, 'away-offline');
  await agrim.goto('/network', { ready: () => agrim.seen('Sam') });

  agrim.calls.length = 0;
  await back();
  expect(await waitFor(async () => (await arrived(one)) + (await arrived(two)) >= 2, { timeout: 30000 }), 'back online, they do not arrive');
  await sleep(4000);
  expect((await arrived(one)) === 1 && (await arrived(two)) === 1, `arrived ${await arrived(one)} and ${await arrived(two)} times`);
  expect(newTokens(agrim) === 1, `${newTokens(agrim)} new tokens`);
  expect(withPublicKey(agrim).length === 0, `with the public key: ${withPublicKey(agrim)}`);
  expect(!(await left(agrim))['meshfolk-offline-queue'], 'the queue is not empty');
  return `opened from the phone after ${opened} ms`;
});

await part('down', 'the sign-in service is down, then busy', async () => {
  const seconds = Number(args.down ?? 120);
  const agrim = await open('Agrim');
  const chat = await chatWith(agrim, 'Sam');
  await openChat(agrim, chat);
  await age(agrim);
  let answer = 503;
  await agrim.ctx.route('**/auth/v1/token**', (route) =>
    answer && route.request().method() === 'POST'
      ? route.fulfill({ status: answer, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: '{"code":"x","message":"x"}' })
      : route.fallback(),
  );
  agrim.calls.length = 0;
  const words = `While it was down ${Date.now()}`;
  await sendMessage(agrim, words);
  await sleep((seconds * 1000) / 2);
  // And the app is opened again in the middle of it.
  await openChat(agrim, chat);
  expect(await agrim.waitSeen(words), 'the message is not there after a restart');
  await sleep((seconds * 1000) / 2);
  expect(agrim.path() === chat && (await agrim.seen(words)), `at ${agrim.path()}`);
  const asked = newTokens(agrim);
  expect(asked >= 2 && asked <= seconds / 8 + 2, `asked ${asked} times in ${seconds} s`);
  expect((await arrived(words)) === 0, 'it arrived without a token');
  await R.shot(agrim.page, 'down');
  answer = 429;
  await sleep(20000);
  expect(agrim.path() === chat && Object.keys(await left(agrim)).some((k) => /auth-token$/.test(k)), 'signed out by a busy service');
  answer = 0;
  expect(await waitFor(async () => (await arrived(words)) === 1, { timeout: 70000 }), 'it does not go on by itself');
  await sleep(3000);
  expect((await arrived(words)) === 1, 'it arrived twice');
  expect(withPublicKey(agrim).length === 0, `with the public key: ${withPublicKey(agrim)}`);
  return `asked ${asked} times in ${seconds} s`;
});

await part('clock', 'two hours ahead, and two hours behind', async () => {
  const maya = await open('Maya', { clock: 2 * HOUR });
  await maya.goto('/inbox');
  await sleep(4000);
  await maya.goto('/network');
  await sleep(4000);
  const data = maya.calls.filter((c) => c.url.startsWith('/rest/v1/')).length;
  expect(newTokens(maya) <= 1, `ahead: ${newTokens(maya)} new tokens with ${data} calls`);
  expect(maya.path() === '/network', `ahead: at ${maya.path()}`);

  const leo = await open('Leo', { clock: -2 * HOUR });
  await age(leo, { clock: false });
  leo.calls.length = 0;
  await leo.goto('/network');
  expect(await waitFor(() => newTokens(leo) === 1), 'behind: no new token');
  await sleep(5000);
  expect(leo.path() === '/network' && newTokens(leo) === 1, `behind: at ${leo.path()} with ${newTokens(leo)} new tokens`);
  expect(!(await leo.seen("Can't reach meshfolk right now")), 'behind: an error screen');
  return `ahead: ${newTokens(maya)} new tokens with ${data} calls`;
});

await part('silent', 'a request that is never answered holds nothing up for long', async () => {
  const agrim = await open('Agrim');
  const chat = await chatWith(agrim, 'Sam');
  await openChat(agrim, chat);
  const held = { messages: 0, versions: 0, asked: 0 };
  await agrim.ctx.route('**/rest/v1/messages*', (route) => (route.request().method() === 'POST' && held.messages++ === 0 ? undefined : route.fallback()));
  await agrim.ctx.route('**/rest/v1/rpc/get_versions', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    held.asked += 1;
    return held.versions++ === 0 ? undefined : route.fallback();
  });
  const [one, two] = ['one', 'two'].map((n) => `Into the void, ${n} ${Date.now()}`);
  await sendMessage(agrim, one);
  await sleep(500);
  await sendMessage(agrim, two);
  const start = Date.now();
  expect(await waitFor(async () => (await arrived(one)) + (await arrived(two)) >= 2, { timeout: 60000 }), `after 60 s: ${await arrived(one)} and ${await arrived(two)}`);
  const took = Math.round((Date.now() - start) / 1000);
  expect(await waitFor(() => held.asked >= 2, { timeout: 90000 }), 'what changed is never asked again');
  expect((await arrived(one)) === 1 && (await arrived(two)) === 1, 'one arrived twice');
  return `both arrived after ${took} s`;
});

await part('month', 'offline after four weeks, and after five', async () => {
  const agrim = await open('Agrim');
  await agrim.goto('/network/people', { ready: () => agrim.seen('Sam') });
  await sleep(2500);
  const older = (days) =>
    agrim.page.evaluate((ms) => {
      const saved = JSON.parse(localStorage.getItem('meshfolk-query-cache'));
      saved.timestamp -= ms;
      for (const q of saved.clientState.queries) q.state.dataUpdatedAt -= ms;
      return JSON.stringify(saved);
    }, days * 24 * HOUR * 1000);
  /** Written while no app runs, which would write its own over it. */
  const reopen = async (text) => {
    await agrim.page.goto(`${base}/manifest.webmanifest`).catch(() => undefined);
    await agrim.page.evaluate((t) => localStorage.setItem('meshfolk-query-cache', t), text);
    await agrim.goto('/network/people');
    await sleep(4000);
  };
  const [four, five] = [await older(28), await older(35)];
  await offline(agrim);
  await reopen(four);
  expect((await agrim.seen('Sam')) && (await agrim.seen('Priya')), `after four weeks: ${(await agrim.bodyText()).replace(/\s+/g, ' ').slice(0, 200)}`);
  await R.shot(agrim.page, 'month-four-weeks');
  await reopen(five);
  expect(agrim.path() !== '/sign-in', 'signed out');
  expect(!(await agrim.seen('Sam')), 'after five weeks Sam is still there');
  await R.shot(agrim.page, 'month-five-weeks');
});

await part('remote', 'signed out everywhere: the open app and the closed one', async () => {
  for (const how of ['open', 'closed', 'closed for an hour']) {
    const agrim = await open('Agrim');
    await openChat(agrim, await chatWith(agrim, 'Sam'));
    await agrim.page.evaluate(() => localStorage.setItem('meshfolk-local:last-place', JSON.stringify({ text: 'St Mary clinic, room 4', at: Date.now() })));
    await sleep(1500);
    if (how === 'closed for an hour') await age(agrim);
    if (how !== 'open') await agrim.page.goto('about:blank');
    const elsewhere = await session(env, agrim.email, PASSWORD);
    const gone = await fetch(`${API}/auth/v1/logout?scope=global`, { method: 'POST', headers: { apikey: env.anonKey, Authorization: `Bearer ${elsewhere.token}` } });
    expect(gone.ok, `sign out everywhere: ${gone.status}`);
    const start = Date.now();
    if (how !== 'open') await agrim.goto('/network');
    expect(await waitFor(() => agrim.path() === '/sign-in', { timeout: 90000 }), `${how}: still at ${agrim.path()}`);
    R.note(`${how}: signed out after ${Math.round((Date.now() - start) / 1000)} s`);
    expect(await waitFor(async () => Object.keys(await left(agrim)).length === 0, { timeout: 5000 }), `${how}: left behind ${Object.keys(await left(agrim))}`);
    await agrim.close();
  }
});

/** Lines about two people, then the app opened again on another screen. */
async function draft(p, secret) {
  const { body } = await p.rpc('get_network', {});
  const [sam, priya] = ['Sam', 'Priya'].map((name) => body.find((c) => c.first_name === name)?.id);
  expect(sam && priya, `${p.name} knows ${body.map((c) => c.first_name)}`);
  const address = `/introduce?with=${sam}&and=${priya}`;
  await p.goto(address, { ready: async () => (await p.page.getByRole('textbox').filter({ visible: true }).count()) === 2 });
  await p.page.getByRole('textbox').filter({ visible: true }).first().fill(secret);
  expect(await waitFor(async () => JSON.stringify(await left(p)).includes(secret), { timeout: 5000 }), 'the draft is not kept');
  return address;
}
const pressSignOut = async (p) => {
  await p.goto('/settings', { ready: () => p.seen('Privacy and data') });
  await p.tap(p.button('Sign out'), 'Sign out');
  const sure = p.page.getByRole('dialog').getByRole('button', { name: 'Sign out', exact: true });
  if (await waitFor(async () => (await sure.count()) > 0 || p.path() === '/sign-in', { timeout: 3000 })) if (p.path() !== '/sign-in') await p.tap(sure, 'Sign out');
  expect(await waitFor(() => p.path() === '/sign-in'), `at ${p.path()}`);
};

await part('leftovers', 'sign out leaves nothing but Appearance', async () => {
  const secret = 'Noor needs somebody who is kind right now';
  const agrim = await open('Agrim');
  const address = await draft(agrim, secret);
  await agrim.page.evaluate(() => localStorage.setItem('meshfolk.theme', 'dark'));
  const before = Object.keys(await left(agrim));
  await pressSignOut(agrim);
  expect(await waitFor(async () => Object.keys(await left(agrim)).length === 0, { timeout: 5000 }), `left behind: ${JSON.stringify(await left(agrim)).slice(0, 300)}`);
  expect((await agrim.page.evaluate(() => localStorage.getItem('meshfolk.theme'))) === 'dark', 'Appearance is gone');
  await R.shot(agrim.page, 'leftovers');
  // And not a moment later, by something that was still on its way.
  await sleep(4000);
  expect(Object.keys(await left(agrim)).length === 0, `written after the sign-out: ${Object.keys(await left(agrim))}`);

  agrim.email = mail('Kai');
  await signIn(agrim);
  await agrim.goto(address);
  await sleep(3000);
  expect(!(await agrim.page.content()).includes(secret) && !JSON.stringify(await left(agrim)).includes(secret), 'the next person reads the draft');
  return `there were ${before.length} keys`;
});

await part('switch', "a private line that is being retried stays out of the next person's account", async () => {
  const secret = `Only for Agrim ${Date.now()}`;
  const agrim = await open('Agrim');
  let blocked = true;
  const sent = [];
  await agrim.ctx.route('**/rest/v1/rpc/set_note', (route) => {
    if (route.request().method() !== 'POST') return route.fallback();
    if (blocked) return route.abort('connectionreset');
    sent.push(route.request().postData());
    return route.fallback();
  });
  await agrim.goto('/network/people', { ready: () => agrim.seen('Sam') });
  await agrim.page.getByRole('button', { name: /^Sam\b/ }).filter({ visible: true }).first().click();
  const slip = agrim.page.getByRole('button', { name: /^Your private line\./ }).filter({ visible: true });
  expect(await waitFor(async () => (await slip.count()) === 1), 'no place for a note');
  await slip.click();
  await agrim.page.getByLabel('Your private line', { exact: true }).filter({ visible: true }).fill(secret);
  await agrim.tap(agrim.button('Save your private line'), 'Save');
  await sleep(4000);
  // Inside the running app: a reload would stop the tries.
  await agrim.page.evaluate(() => {
    history.pushState({}, '', '/settings');
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
  expect(await agrim.waitSeen('Privacy and data'), `at ${agrim.path()}`);
  await agrim.tap(agrim.button('Sign out'), 'Sign out');
  await agrim.tap(agrim.page.getByRole('dialog').getByRole('button', { name: 'Sign out', exact: true }), 'Sign out');
  expect(await waitFor(() => agrim.path() === '/sign-in'), `at ${agrim.path()}`);
  await agrim.tap(agrim.button('Continue with email'), 'Continue with email');
  await agrim.waitSeen('Sign in with email');
  await agrim.fill('Email', mail('Kai'));
  await agrim.fill('Password', PASSWORD);
  await agrim.tap(agrim.button('Sign in'), 'Sign in');
  expect(await waitFor(() => agrim.path() === '/network', { timeout: 30000 }), `Kai is at ${agrim.path()}`);
  blocked = false;
  await sleep(40000);
  expect(sent.length === 0, `sent for Kai: ${sent}`);
  const { rows } = await db.query('select count(*)::int n from public.connection_notes where body = $1', [secret]);
  expect(rows[0].n === 0, 'it is in the database');
});

const ok = R.finish();
await browser.close();
await db.end();
await hosting?.stop();
process.exit(ok ? 0 : 1);
