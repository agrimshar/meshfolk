// Asks and requests in real browsers, through the UI, with the server checked behind it. One ask
// walked from the first word to the yes is tests/e2e/inbox.mjs; this script holds the rules around it.
//
//   node tests/e2e/asks.mjs [--base=http://localhost:8081] [--out=<dir>] [--only=sort,stop,introduce,limits,layout]
//
// sort      (world r08s..., --connected) Agrim has 6 asks to Sam, made minutes apart, in mixed
//           states. "You asked" reads waiting, then the yes, then closed, newest first in each, the
//           same as get_inbox, with the day each one closes, after a reload and with no cached data.
//           A pass and a "Not now" read as waiting until their day (nobody is told). Sam's Past
//           requests: what is over for him, newest first, under the month; the rest stays under
//           "You introduced". Two closed asks moved 15 days back: Agrim's Past requests.
// stop      (world r08c..., --connected --limits: the real limits) Agrim asks Sam from search; the
//           pill turns into "Asked" (search and person page) and opens the ask; the server refuses a
//           second open ask, and a stop from Sam or Priya. Agrim stops waiting from Inbox (taps
//           counted, focus stays in the popup); Sam's card goes with no sign; the pill reads "Ask
//           again at H:MM", disabled, with the full time as its label; the server says ask_cooldown.
//           Then he asks from Sam's page, Sam introduces Priya, Agrim stops from "Asked", and
//           Priya's card and dot go with no sign.
// introduce (world r08v..., --connected --four) An ask spoken into the field (the browser's speech
//           recognizer is a stand-in: no microphone opens). Sam introduces Priya and Ravi, a note
//           each; each sees only their own. Priya says yes, Ravi not now: Agrim has one group chat,
//           and "Ravi" is nowhere in his DOM, storage or received data; the server refuses to stop
//           an answered ask, and its row opens the chat. Then three more people meet Sam: with three
//           picked there is no "Add another"; two say yes: two chats, neither sees the other, and
//           the row opens the newest.
// limits    (the stop world's Agrim; get_ask_status answered by the test) The Ask popup with 5 asks
//           waiting and at the daily limit: the line, and Send disabled; the daily line goes by
//           itself when daily_free_at passes.
// layout    (world r08m..., --connected --four) Chromium, and WebKit where it is installed, at
//           320x568, 375x667 and 390x844, light and dark: the Asked pill, the opened ask and its
//           confirm, "Ask again at 12:40", the Ask popup, the rows, the card, the people to pick
//           from and the two-note confirm. Nothing leaves the window, no word breaks inside itself,
//           "Introduce someone" is the one filled button, and the popup's chain never touches its
//           close button.
//
// Prints one line per check, saves numbered screenshots and results.json into --out (default:
// a new folder in the OS temp folder), exits 1 if a check failed.
// Needs: the app at --base, the local Supabase stack (`supabase status`: the database URL moves
// request times back, see lib/asks.mjs), pg from tests/backend, Chromium and WebKit for
// tests/e2e. Cameras: Chromium runs with the fake camera only (nothing here opens one).
// Microphone: every page gets the speech stand-in of lib/speech.mjs before any app code.
// Accounts stay; each run seeds its own worlds.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

import { chromium, webkit } from 'playwright';

import {
  ageRequests,
  call,
  freeToAsk,
  meet,
  refusal,
  session,
  setAskedAgo,
  signUp,
} from './lib/asks.mjs';
import { fakeCameraArgs, writeY4m } from './lib/camera.mjs';
import { defaultOutDir, parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { inboxDot, search, signIn, tab } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';
import { assertNoRealMic, micPromptStub, speechStub } from './lib/speech.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const stamp = Date.now().toString(36);
const tag = stamp.slice(-5);
const out = path.resolve(String(args.out ?? defaultOutDir(`asks-${stamp}`)));
const only = args.only ? new Set(String(args.only).split(',')) : null;
const runs = (name) => !only || only.has(name);
mkdirSync(out, { recursive: true });
const env = readEnv();
const R = createReport(out);
const PASSWORD = 'meshfolk-dev';
const QUERY_CACHE_KEY = 'meshfolk-query-cache';
const STATUS_ROUTE = '**/rest/v1/rpc/get_ask_status';

const camFile = path.join(out, 'fake-camera.y4m');
writeY4m(camFile, null);
const launchArgs = fakeCameraArgs(camFile);
if (!launchArgs.includes('--use-fake-device-for-media-stream')) throw new Error('refusing to start: Chromium would not have the fake camera');
const browser = await chromium.launch({ args: launchArgs });
R.note(`base ${base}, out ${out}`);

const email = (world, key) => `${world}.${key}@meshfolk.test`;

function seed(world, flags) {
  execFileSync('npm', ['--prefix', path.join(repoRoot, 'tests/backend'), 'run', 'seed', '--', `--world=${world}`, ...flags], {
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  R.note(`world ${world} seeded (${flags.join(' ')})`);
}

const failedSteps = new Set();
async function step(name, { needs = [], who = [], key } = {}, fn) {
  const missing = needs.filter((n) => failedSteps.has(n));
  if (missing.length) {
    if (key) failedSteps.add(key);
    return R.record(name, false, `not run: needs ${missing.join(', ')}`);
  }
  const ok = await R.check(name, fn);
  if (!ok) {
    if (key) failedSteps.add(key);
    for (const p of who) await R.shot(p?.page, `FAIL-${p?.label}-${name.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}`);
  }
  return ok;
}

/** A person in their own context with the speech stand-in; signed in through the UI. */
async function person(b, world, key, name, extra = {}) {
  const p = new Person({ browser: b, name, email: email(world, key), password: PASSWORD, base, env, label: `${key}`, ...extra });
  await p.open(extra.storageState);
  await p.ctx.addInitScript(speechStub);
  await p.ctx.addInitScript(micPromptStub);
  if (extra.viewport) await p.page.setViewportSize(extra.viewport);
  if (!extra.storageState) await signIn(p);
  return p;
}

const dialog = (p) => p.page.getByRole('dialog').filter({ visible: true });
const inDialog = (p, name) => dialog(p).getByRole('button', { name, exact: true });

/** The rows of "You asked", in screen order: { label, text }. */
function myRows(p) {
  return p.page
    .getByRole('button', { name: /^(You asked |\S+ introduced you to |\S+ can help\.)/ })
    .filter({ visible: true })
    .evaluateAll((els) => els.map((e) => ({ label: e.getAttribute('aria-label'), text: e.innerText.replace(/\s+/g, ' ').trim() })));
}

/** Close what tells of a yes ("Sam introduced you to Priya"): it comes by itself, over any tab. */
async function hearNews(p) {
  await waitFor(async () => (await p.dialogs()) > 0, { timeout: 4000 });
  await p.closePopups();
}

/** Forget every cached query and load `url` again (the persister writes at most once a second). */
async function freshLoad(p, url, ready) {
  await sleep(1200);
  await p.page.evaluate((k) => localStorage.removeItem(k), QUERY_CACHE_KEY).catch(() => {});
  await p.goto(url, { ready });
}

/** "Waiting. Closes next Thursday." for each closes_at, computed here from the rules (not from the app's code). */
function expectedCloses(p, isoList) {
  return p.page.evaluate((list) => {
    const dayOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const now = new Date();
    return list.map((iso) => {
      const d = new Date(iso);
      const days = Math.round((dayOf(d) - dayOf(now)) / 86400000);
      const weekday = d.toLocaleDateString('en-US', { weekday: 'long' });
      return `Waiting. Closes ${days === 1 ? 'tomorrow' : days === 7 ? `next ${weekday}` : weekday}.`;
    });
  }, isoList);
}

/** "Ask again at H:MM" and its label for a cooldown end, rounded up to the minute. */
function expectedCooldown(p, iso, name) {
  return p.page.evaluate(
    ([iso, name]) => {
      const d = new Date(Math.ceil(Date.parse(iso) / 60000) * 60000);
      const now = new Date();
      const dayOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
      const t = `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
      const ahead = Math.round((dayOf(d) - dayOf(now)) / 86400000);
      const when = ahead <= 0 ? 'today' : ahead === 1 ? 'tomorrow' : d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return { visible: `Ask again at ${t}`, label: `Ask ${name} again at ${t} ${d.getHours() < 12 ? 'AM' : 'PM'} ${when}` };
    },
    [iso, name],
  );
}

/** Nothing tells this person a request went: no notice, no popup, no "cancelled". */
async function noSign(p) {
  const text = await p.bodyText();
  const found = [];
  if (text.includes('This request has closed.')) found.push('"This request has closed."');
  if (/cancell?ed/i.test(text)) found.push('"cancelled"');
  if ((await p.dialogs()) > 0) found.push('a popup');
  return found;
}

/** Where `word` or `id` shows in this person's page: DOM, storage, received data. */
async function leaks(p, word, id) {
  const found = [];
  const dom = await p.page.evaluate(() => document.documentElement.outerHTML);
  const storage = await p.page.evaluate(() => JSON.stringify({ ...localStorage }));
  if (dom.includes(word)) found.push(`"${word}" in DOM`);
  if (id && dom.includes(id)) found.push('id in DOM');
  if (storage.includes(word)) found.push(`"${word}" in storage`);
  if (id && storage.includes(id)) found.push('id in storage');
  for (const r of p.received) {
    if (r.body.includes(word) || (id && r.body.includes(id))) found.push(`${r.kind} ${r.url.replace(env.supabaseUrl, '').slice(0, 60)}`);
  }
  return [...new Set(found)];
}

async function openSamProfile(p, samId, ready) {
  await p.goto(`/person/${samId}`, { ready: ready ?? (() => p.seen('Sam')) });
}

async function searchFundraising(p, ready) {
  await p.goto('/network', { ready: () => p.role('textbox', 'Search your network').count() });
  await search(p, 'fundraising');
  return waitFor(ready ?? (() => p.seen('1 person can help')), { timeout: 12000 });
}

/** Words broken inside themselves ("Fundraising" / ", Venture") in what the page shows. [] when none. */
function brokenWords(page) {
  return page.evaluate(() => {
    const out = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      if (!t.parentElement?.checkVisibility()) continue;
      const text = t.textContent ?? '';
      let prevTop = null;
      for (let i = 0; i < text.length; i++) {
        const range = document.createRange();
        range.setStart(t, i);
        range.setEnd(t, i + 1);
        const rect = range.getClientRects()[0];
        if (!rect) continue;
        if (prevTop !== null && rect.top > prevTop + 2 && !/\s/.test(text[i - 1]) && !/\s/.test(text[i]) && text[i - 1] !== '-') {
          out.push(`${text.slice(Math.max(0, i - 12), i)}|${text.slice(i, i + 8)}`);
        }
        prevTop = rect.top;
      }
    }
    return out;
  });
}

/** Sam's card for Agrim's ask, then the people to pick from. */
async function openPick(p) {
  await p.tap(p.button('Introduce someone'), 'Introduce someone');
  expect(await p.waitSeen('Who could help Agrim?', 10000), 'no list of people');
}
const candidate = (p, name) => p.role('button', new RegExp(`^${name}\\.`), { exact: false });

/** A get_ask_status answered by the test: open_count, daily_count, daily_free_at, mutuals. */
async function fakeStatus(p, body) {
  await p.page.unroute(STATUS_ROUTE).catch(() => {});
  await p.page.route(STATUS_ROUTE, (route) =>
    route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ open_count: 0, open_limit: 5, daily_count: 0, daily_limit: 10, daily_free_at: null, mutuals: [], ...body }),
    }),
  );
}

let stopAgrim = null; // the limits run reuses the stop world's Agrim

try {
  // ── sort (order, segments) ───────────────────────────────────────────────────────────────────
  if (runs('sort')) {
    const W = `r08s${tag}`;
    seed(W, ['--connected']);
    const A = await session(env, email(W, 'agrim'), PASSWORD);
    const S = await session(env, email(W, 'sam'), PASSWORD);
    const P = await session(env, email(W, 'priya'), PASSWORD);
    const ask = {};
    const tagsFor = ['fundraising', 'hiring', 'design', 'climate', 'ceramics', 'legal'];
    await step('sort: 6 asks to Sam in mixed states (server functions)', { key: 'sort-setup' }, async () => {
      for (let n = 1; n <= 6; n++) {
        ask[n] = await call(env, A, 'create_intro_request', { p_mutual: S.userId, p_message: `Hi Sam, sort check ${n}`, p_tags: [tagsFor[n - 1]] });
      }
      const introduce = (n) => call(env, S, 'submit_vouch', { p_request: ask[n], p_targets: [{ target: P.userId, note: 'Priya, meet Agrim.' }] });
      await call(env, S, 'pass_on_request', { p_request: ask[1] });
      await introduce(3);
      await call(env, P, 'respond_to_intro', { p_request: ask[3], p_accept: false });
      await introduce(4);
      await introduce(5);
      await call(env, P, 'respond_to_intro', { p_request: ask[5], p_accept: true });
      // Asked minutes apart, in an order that differs from the order they were made in.
      await setAskedAgo([
        { id: ask[1], minutesAgo: 5 },
        { id: ask[2], minutesAgo: 50 },
        { id: ask[3], minutesAgo: 15 },
        { id: ask[4], minutesAgo: 30 },
        { id: ask[5], minutesAgo: 60 },
        { id: ask[6], minutesAgo: 40 },
      ]);
      const inbox = await call(env, A, 'get_inbox');
      return inbox.filter((r) => r.role === 'requester').map((r) => `${r.message.slice(-1)}:${r.status}`).join(' ');
    });
    // Waiting (newest first; 1 was passed on and 3 got a "Not now": nobody is told), then the yes (5).
    const WANT = [1, 3, 4, 6, 2, 5];
    let agrim = null;
    const order = async () => (await myRows(agrim)).map((r) => Number(/sort check (\d)/i.exec(r.text)?.[1] ?? 0));
    await step('sort: "You asked" reads waiting, the yes, closed, newest first in each, as get_inbox sends it', { needs: ['sort-setup'], key: 'sort-ui' }, async () => {
      agrim = await person(browser, W, 'agrim', 'Agrim');
      await agrim.goto('/inbox?segment=requests', { ready: () => agrim.seen('You asked') });
      await hearNews(agrim);
      const got = await waitFor(async () => {
        const o = await order();
        return o.length === 6 ? o : null;
      }, { timeout: 15000 });
      await R.shot(agrim.page, 'sort-agrim-you-asked');
      const server = (await call(env, A, 'get_inbox')).filter((r) => r.role === 'requester').map((r) => Number(r.message.slice(-1)));
      expect(JSON.stringify(got) === JSON.stringify(WANT), `screen ${JSON.stringify(got)}, want ${JSON.stringify(WANT)}`);
      expect(JSON.stringify(server) === JSON.stringify(WANT), `get_inbox ${JSON.stringify(server)}`);
      const rows = await myRows(agrim);
      const status = rows.map((r) => /Waiting|introduced you to Priya|Closed/.exec(r.text)?.[0]);
      expect(status.join(',') === 'Waiting,Waiting,Waiting,Waiting,Waiting,introduced you to Priya', `rows ${status}`);
      return rows.map((r) => r.text).join(' | ');
    });
    await step('sort: each waiting row shows its ask and the day it closes', { needs: ['sort-ui'] }, async () => {
      const inbox = (await call(env, A, 'get_inbox')).filter((r) => r.role === 'requester' && r.status === 'waiting');
      const want = await expectedCloses(agrim, inbox.map((r) => r.closes_at));
      const rows = await myRows(agrim);
      const bad = inbox.filter((r, i) => !rows[i].text.includes(want[i]) || !rows[i].text.includes(`Sort check ${r.message.slice(-1)}`));
      expect(bad.length === 0, `rows ${JSON.stringify(rows)} want ${want}`);
      return want.join(' ');
    });
    await step('sort: the same order after a reload, and after a load with no cached data', { needs: ['sort-ui'], who: [agrim] }, async () => {
      await agrim.page.reload({ waitUntil: 'domcontentloaded' });
      // The ?segment= link was used once and left the address: a reload opens on Chats (F15's
      // rule: nothing needs Agrim's answer). Requests is one tap.
      const requests = agrim.page.getByRole('tablist', { name: 'Inbox', exact: true }).getByRole('tab', { name: /^Requests/ });
      await requests.first().waitFor({ timeout: 30000 });
      const opened = await waitFor(async () => {
        const t = await agrim.page.getByRole('tablist', { name: 'Inbox', exact: true }).getByRole('tab', { selected: true }).first().textContent();
        return t ?? null;
      }, { timeout: 15000 });
      if (!(await agrim.seen('You asked'))) await agrim.tap(requests, 'Requests');
      const a = await waitFor(async () => {
        const o = await order();
        return o.length === 6 ? o : null;
      }, { timeout: 20000 });
      await freshLoad(agrim, '/inbox?segment=requests', () => agrim.seen('You asked'));
      const b = await waitFor(async () => {
        const o = await order();
        return o.length === 6 ? o : null;
      }, { timeout: 20000 });
      expect(JSON.stringify(a) === JSON.stringify(WANT) && JSON.stringify(b) === JSON.stringify(WANT), `reload ${JSON.stringify(a)}, fresh ${JSON.stringify(b)}`);
      return `after the reload Inbox opened on ${opened} (address ${agrim.path()}${new URL(agrim.page.url()).search})`;
    });
    await step('F15: the segments read Chats, Requests (one tablist); Requests is chosen by the link', { needs: ['sort-ui'] }, async () => {
      const tabs = await agrim.page.getByRole('tablist', { name: 'Inbox', exact: true }).getByRole('tab').allTextContents();
      const lists = await agrim.page.getByRole('tablist', { name: 'Inbox', exact: true }).count();
      expect(lists === 1 && tabs.map((t) => t.trim()).join(',').startsWith('Chats') && /Requests/.test(tabs[1] ?? ''), `${lists} tablists: ${JSON.stringify(tabs)}`);
      return tabs.join(' | ');
    });
    await step('sort: for Sam, 3 and 4 still wait under "You introduced"; what is over is in Past requests, newest first', { needs: ['sort-setup'] }, async () => {
      const sam = await person(browser, W, 'sam', 'Sam');
      try {
        await sam.goto('/inbox?segment=requests', { ready: () => sam.seen('You introduced') });
        await hearNews(sam);
        // Priya said "Not now" to 3: Sam sees the same line as for 4.
        const waiting = await waitFor(async () => ((await sam.text('Waiting for Priya').count()) === 2 ? 2 : null), { timeout: 15000 });
        expect(waiting === 2, `${await sam.text('Waiting for Priya').count()} rows wait for Priya`);
        await R.shot(sam.page, 'sort-sam-introduced');
        await sam.goto('/inbox/past-requests', { ready: () => sam.seen('Past requests') });
        await waitFor(() => sam.seen('You passed.', { exact: false }), { timeout: 15000 });
        await R.shot(sam.page, 'sort-sam-past');
        const text = await sam.bodyText();
        const month = new Date().toLocaleDateString('en-US', { month: 'long' });
        // 1 (5 minutes ago) was passed on; 5 (60) opened a chat.
        const at = [text.indexOf(month), text.indexOf('You passed'), text.indexOf('You introduced Agrim to Priya')];
        expect(at.every((x) => x >= 0) && at[0] < at[1] && at[1] < at[2], `order ${at}: ${text.replace(/\s+/g, ' ').slice(0, 400)}`);
        expect(text.split('You introduced Agrim').length === 2, 'an introduction that still waits is in Past requests');
      } finally {
        await sam.close();
      }
    });
    await step('sort: after its day an ask reads Closed, the same for a pass and a "Not now"; a week later both are in Past requests', { needs: ['sort-ui'] }, async () => {
      expect((await ageRequests(A.userId, 8 * 24 * 60, [ask[1], ask[3]])) === 2, 'did not move 2 requests');
      await freshLoad(agrim, '/inbox?segment=requests', () => agrim.seen('You asked'));
      const closed = await waitFor(async () => (JSON.stringify(await order()) === '[4,6,2,5,1,3]' ? await myRows(agrim) : null), { timeout: 15000 });
      expect(closed, `Inbox now ${JSON.stringify(await order())}`);
      const words = closed.slice(-2).map((r) => r.text.replace(/check \d/, 'check N'));
      expect(words[0] === words[1] && words[0].includes('Closed'), `closed rows ${JSON.stringify(words)}`);
      expect((await ageRequests(A.userId, 7 * 24 * 60, [ask[1], ask[3]])) === 2, 'did not move 2 requests');
      await freshLoad(agrim, '/inbox?segment=requests', () => agrim.seen('You asked'));
      const left = await waitFor(async () => ((await order()).length === 4 ? await order() : null), { timeout: 15000 });
      expect(JSON.stringify(left) === '[4,6,2,5]', `Inbox now ${JSON.stringify(await order())}`);
      await agrim.goto('/inbox/past-requests', { ready: () => agrim.seen('Past requests') });
      await waitFor(() => agrim.seen('Sort check 1', { exact: false }), { timeout: 15000 });
      await R.shot(agrim.page, 'sort-agrim-past');
      const text = await agrim.bodyText();
      const asked = new Date(Date.now() - 15 * 86400000 - 5 * 60000);
      const today = new Date();
      // The month we are in has no year; every other month has its year ("November 2026").
      const thisMonth = asked.getFullYear() === today.getFullYear() && asked.getMonth() === today.getMonth();
      const month = asked.toLocaleDateString('en-US', thisMonth ? { month: 'long' } : { month: 'long', year: 'numeric' });
      const i1 = text.indexOf('Sort check 1');
      const i3 = text.indexOf('Sort check 3');
      expect(text.includes(month) && text.indexOf(month) < i1, `no "${month}" header above the rows`);
      expect(i1 >= 0 && i3 > i1, `order: 1 at ${i1}, 3 at ${i3}`);
      const past = await call(env, A, 'get_past_requests');
      expect(past.map((r) => r.message.slice(-1)).join(',') === '1,3', `get_past_requests ${past.map((r) => r.message).join(', ')}`);
    });
    await agrim?.close();
  }

  // ── stop ──────────────────────────────────────────────────────────────────────────────
  if (runs('stop') || runs('limits')) {
    const W = `r08c${tag}`;
    seed(W, ['--connected', '--limits']);
    const A = await session(env, email(W, 'agrim'), PASSWORD);
    const S = await session(env, email(W, 'sam'), PASSWORD);
    const P = await session(env, email(W, 'priya'), PASSWORD);
    const agrim = await person(browser, W, 'agrim', 'Agrim');
    stopAgrim = agrim;
    await assertNoRealMic(agrim.page);
    const state = {};
    if (runs('stop')) {
      const sam = await person(browser, W, 'sam', 'Sam');
      const priya = await person(browser, W, 'priya', 'Priya');
      await step('stop: Agrim asks Sam from search; Inbox shows the ask, waiting, with the day it closes', { who: [agrim], key: 'c-ask' }, async () => {
        expect(await searchFundraising(agrim), 'no "1 person can help"');
        await agrim.tap(agrim.button('Ask Sam'), 'Ask Sam');
        await dialog(agrim).first().waitFor({ timeout: 8000 });
        const send = inDialog(agrim, 'Send to Sam');
        expect(await waitFor(async () => (await send.getAttribute('aria-disabled')) !== 'true', { timeout: 8000 }), 'Send to Sam stays disabled');
        await agrim.tap(send, 'Send to Sam');
        expect(await waitFor(async () => agrim.path() === '/inbox', { timeout: 10000 }), `not on Inbox: ${agrim.path()}`);
        const rows = await waitFor(async () => {
          const r = await myRows(agrim);
          return r.length === 1 && /Waiting/.test(r[0].text) ? r : null;
        }, { timeout: 10000 });
        expect(rows, `rows ${JSON.stringify(await myRows(agrim))}`);
        const mine = (await call(env, A, 'get_inbox')).find((r) => r.role === 'requester');
        state.first = mine;
        const [want] = await expectedCloses(agrim, [mine.closes_at]);
        expect(rows[0].text.includes(want), `row "${rows[0].text}" does not say "${want}"`);
        await R.shot(agrim.page, 'stop-agrim-waiting');
        // Back on Network with no reload: the search is still open and its pill already reads Asked.
        await agrim.tap(tab(agrim, 'Network'), 'Network tab');
        expect(await waitFor(async () => (await agrim.button('Asked Sam').count()) > 0, { timeout: 8000 }), 'the open search still offers "Ask Sam" after the send');
        return rows[0].label;
      });
      await step('F24: while it is open the server refuses a second ask to Sam (ask_open); Sam and Priya cannot stop it', { needs: ['c-ask'] }, async () => {
        const again = await refusal(env, A, 'create_intro_request', { p_mutual: S.userId, p_message: 'Hi Sam, another ask', p_tags: ['angel-investing'] });
        const bySam = await refusal(env, S, 'cancel_intro_request', { p_request: state.first.id });
        const byPriya = await refusal(env, P, 'cancel_intro_request', { p_request: state.first.id });
        expect(again === 'ask_open', `second ask: ${again}`);
        expect(bySam === 'not_allowed' && byPriya === 'not_allowed', `Sam ${bySam}, Priya ${byPriya}`);
      });
      await step('F24: the search pill reads "Asked" (label "Asked Sam"), outlined, and opens the ask', { needs: ['c-ask'], who: [agrim], key: 'c-asked' }, async () => {
        expect(await searchFundraising(agrim, () => agrim.button('Asked Sam').count()), 'no "Asked Sam" pill');
        expect((await agrim.button('Ask Sam').count()) === 0, '"Ask Sam" still offered');
        const pill = agrim.button('Asked Sam').first();
        expect((await pill.innerText()).trim() === 'Asked', `pill text "${await pill.innerText()}"`);
        await R.shot(agrim.page, 'stop-agrim-search-asked');
        await agrim.tap(pill, 'Asked');
        await dialog(agrim).first().waitFor({ timeout: 8000 });
        const words = (await dialog(agrim).first().innerText()).replace(/\s+/g, ' ');
        expect(words.includes('You asked Sam') && words.includes(state.first.message) && words.includes('Waiting'), `popup: ${words}`);
        expect((await inDialog(agrim, 'Stop waiting').count()) === 1 && (await inDialog(agrim, 'Close').count()) === 1, `buttons: ${words}`);
        await R.shot(agrim.page, 'stop-agrim-request-popup');
        await agrim.tap(inDialog(agrim, 'Close'), 'Close');
        expect(await waitFor(async () => (await agrim.dialogs()) === 0, { timeout: 5000 }), 'popup did not close');
      });
      await step('F24: Sam\'s page shows "Asked" in place of "Ask Sam for help", and it opens the same popup', { needs: ['c-ask'], who: [agrim] }, async () => {
        await openSamProfile(agrim, S.userId, () => agrim.button('Asked Sam').count());
        expect((await agrim.button('Ask Sam for help').count()) === 0, '"Ask Sam for help" still offered');
        await R.shot(agrim.page, 'stop-agrim-profile-asked');
        await agrim.tap(agrim.button('Asked Sam'), 'Asked');
        expect(await waitFor(async () => (await dialog(agrim).allInnerTexts()).join(' ').includes('You asked Sam'), { timeout: 8000 }), 'no request popup');
        await agrim.tap(inDialog(agrim, 'Close'), 'Close');
      });
      await step('F25: Agrim stops waiting from Inbox: Inbox, Requests, row, Stop waiting, confirm; the row reads Closed', { needs: ['c-ask'], who: [agrim, sam], key: 'c-cancel' }, async () => {
        await sam.goto('/inbox?segment=requests', { ready: () => sam.seen('Agrim asks you') });
        await agrim.goto('/network', { ready: () => agrim.role('textbox', 'Search your network').count() });
        const taps = await agrim.measure('Stop waiting', async () => {
          await agrim.tap(tab(agrim, 'Inbox'), 'Inbox tab');
          await sleep(800);
          if (!(await agrim.seen('You asked'))) {
            await agrim.tap(agrim.page.getByRole('tablist', { name: 'Inbox', exact: true }).getByRole('tab', { name: /^Requests/ }), 'Requests');
          }
          await agrim.tap(agrim.page.getByRole('button', { name: /^You asked Sam\./ }), 'row');
          await dialog(agrim).first().waitFor({ timeout: 8000 });
          await agrim.tap(inDialog(agrim, 'Stop waiting'), 'Stop waiting');
          expect(await agrim.waitSeen('Stop waiting for Sam?', 5000), 'no "Stop waiting for Sam?"');
          expect(await agrim.seen('Your ask closes now, and Sam can no longer answer it.'), 'the confirm does not say what happens');
          // Popup focusKey: the pressed button is gone, so focus goes back onto the card, and
          // Tab reaches the confirm's own buttons, never the page under the scrim.
          const inside = () => agrim.page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
          expect(await waitFor(inside, { timeout: 3000 }), 'focus fell out of the popup after "Stop waiting"');
          await agrim.page.keyboard.press('Tab');
          const next = await agrim.page.evaluate(() => document.activeElement?.closest('[role="dialog"]') ? (document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent) : 'outside');
          expect(['Stop waiting', 'Keep waiting'].includes(next), `Tab went to "${next}"`);
          await R.shot(agrim.page, 'stop-agrim-confirm');
          await agrim.tap(inDialog(agrim, 'Stop waiting'), 'confirm Stop waiting');
        });
        expect(await waitFor(async () => (await agrim.dialogs()) === 0, { timeout: 10000 }), 'the popup did not close');
        const closed = await waitFor(async () => {
          const r = await myRows(agrim);
          return r.length === 1 && /Closed/.test(r[0].text) ? r : null;
        }, { timeout: 10000 });
        expect(closed, `rows ${JSON.stringify(await myRows(agrim))}`);
        await R.shot(agrim.page, 'stop-agrim-closed');
        expect(taps.length <= 5, `taps ${taps.join(', ')}`);
        return `${taps.length} taps: ${taps.join(', ')} (4 when Inbox already shows Requests)`;
      });
      await step('F25: Sam\'s card goes, with no notice, popup or "cancelled"', { needs: ['c-cancel'], who: [sam] }, async () => {
        expect(await sam.waitGone('Agrim asks you', 15000), 'the card stays');
        await sleep(2000);
        const found = await noSign(sam);
        await R.shot(sam.page, 'stop-sam-after');
        expect(found.length === 0, found.join(', '));
      });
      await step('F24: the pill reads "Ask again at H:MM", disabled, labelled with the full time of get_ask_status; the server says ask_cooldown', { needs: ['c-cancel'], who: [agrim], key: 'c-cool' }, async () => {
        const status = await call(env, A, 'get_ask_status');
        const entry = status.mutuals.find((m) => m.mutual_id === S.userId);
        expect(entry && !entry.open_request_id && entry.cooldown_until, `status ${JSON.stringify(status)}`);
        const want = await expectedCooldown(agrim, entry.cooldown_until, 'Sam');
        expect(await searchFundraising(agrim, () => agrim.button(want.label).count()), `no "${want.label}" (buttons: ${await agrim.page.getByRole('button', { name: /Sam/ }).evaluateAll((e) => e.map((x) => x.getAttribute('aria-label')))})`);
        const pill = agrim.button(want.label).first();
        expect((await pill.innerText()).trim() === want.visible, `pill "${await pill.innerText()}", want "${want.visible}"`);
        expect((await pill.getAttribute('aria-disabled')) === 'true', 'the pill is not disabled');
        await pill.click({ force: true }).catch(() => {});
        await sleep(600);
        expect((await agrim.dialogs()) === 0, 'a disabled pill opened a popup');
        await R.shot(agrim.page, 'stop-agrim-search-cooldown');
        await openSamProfile(agrim, S.userId, () => agrim.button(want.label).count());
        await R.shot(agrim.page, 'stop-agrim-profile-cooldown');
        const code = await refusal(env, A, 'create_intro_request', { p_mutual: S.userId, p_message: 'Hi Sam, again', p_tags: ['angel-investing'] });
        expect(code === 'ask_cooldown', `server: ${code}`);
        return `${want.visible} / ${want.label} (cooldown_until ${entry.cooldown_until})`;
      });
      await step('from Sam\'s page: the ask field, two examples, who reads it; Send holds until there are words', { needs: ['c-cancel'], who: [agrim], key: 'c-ask2' }, async () => {
        expect((await freeToAsk(env, A, S.userId)) >= 1, 'nothing moved past the cooldown');
        await freshLoad(agrim, `/person/${S.userId}`, () => agrim.button('Ask Sam for help').count());
        await agrim.tap(agrim.button('Ask Sam for help'), 'Ask Sam for help');
        await dialog(agrim).first().waitFor({ timeout: 8000 });
        expect(await agrim.waitSeen('Ask Sam, or someone Sam knows', 5000), 'no title');
        expect(await agrim.seen('Only Sam and the people Sam picks see this.'), 'it does not say who reads it');
        const field = dialog(agrim).getByRole('textbox');
        const send = inDialog(agrim, 'Send to Sam');
        expect((await send.getAttribute('aria-disabled')) === 'true', 'Send is enabled before there are words');
        await agrim.tap(inDialog(agrim, 'Could you look at my landing page?'), 'an example');
        expect((await field.inputValue()) === 'Could you look at my landing page?', `the example gives "${await field.inputValue()}"`);
        await field.fill('Someone who knows angel investors');
        expect(await waitFor(async () => (await send.getAttribute('aria-disabled')) !== 'true', { timeout: 8000 }), 'Send stays disabled');
        await R.shot(agrim.page, 'stop-agrim-person-ask');
        await agrim.tap(send, 'Send to Sam');
        expect(await waitFor(async () => agrim.path() === '/inbox', { timeout: 10000 }), `not on Inbox: ${agrim.path()}`);
        state.second = (await call(env, A, 'get_inbox')).find((r) => r.role === 'requester' && r.status === 'waiting');
        expect(state.second?.message === 'Someone who knows angel investors' && state.second.tags.length === 0, `request ${JSON.stringify(state.second)}`);
      });
      await step('Sam introduces Priya', { needs: ['c-ask2'], who: [sam], key: 'c-vouch' }, async () => {
        await sam.goto('/inbox?segment=requests', { ready: () => sam.seen('Agrim asks you') });
        await openPick(sam);
        await sam.tap(candidate(sam, 'Priya'), 'Priya');
        expect(await sam.waitSeen('Introduce Agrim to Priya?', 8000), 'no confirm');
        await sam.tap(inDialog(sam, 'Introduce Agrim'), 'confirm');
        expect(await sam.waitGone('Agrim asks you', 10000), 'the card stays');
      });
      await step('F25: Agrim stops waiting from Sam\'s page; Priya\'s card goes with no sign and her dot goes; Sam is not told', { needs: ['c-vouch'], who: [agrim, priya] }, async () => {
        await priya.goto('/inbox?segment=requests', { ready: () => priya.seen('Sam wants you to meet Agrim') });
        await R.shot(priya.page, 'stop-priya-card');
        await openSamProfile(agrim, S.userId, () => agrim.button('Asked Sam').count());
        await agrim.tap(agrim.button('Asked Sam'), 'Asked');
        await agrim.tap(inDialog(agrim, 'Stop waiting'), 'Stop waiting');
        await agrim.waitSeen('Stop waiting for Sam?', 5000);
        await agrim.tap(inDialog(agrim, 'Stop waiting'), 'confirm');
        expect(await waitFor(async () => (await agrim.dialogs()) === 0, { timeout: 10000 }), 'the popup did not close');
        expect(await agrim.waitSeen('Ask again at', 10000, { exact: false }), 'the button is not "Ask again at" after it');
        expect(await priya.waitGone('Sam wants you to meet Agrim', 15000), 'Priya\'s card stays');
        await sleep(2000);
        const found = await noSign(priya);
        await R.shot(priya.page, 'stop-priya-after');
        expect(found.length === 0, found.join(', '));
        await priya.tap(tab(priya, 'Network'), 'Network tab');
        expect(await waitFor(async () => !(await inboxDot(priya)), { timeout: 10000 }), 'Priya\'s Inbox dot stays');
        const r = (await call(env, A, 'get_inbox')).filter((x) => x.role === 'requester').map((x) => x.status);
        expect(r.every((x) => x === 'closed'), `Agrim's requests: ${r}`);
        const sams = (await call(env, S, 'get_inbox')).find((x) => x.id === state.second.id);
        expect(sams?.status === 'waiting', `Sam reads ${sams?.status}: he is told`);
      });
      await sam.close();
      await priya.close();
    }
  }

  // ── limits (F24, the two lines) ───────────────────────────────────────────────────────
  if (runs('limits') && stopAgrim) {
    const agrim = stopAgrim;
    let creates = 0;
    agrim.page.on('request', (r) => {
      if (r.url().includes('/rpc/create_intro_request')) creates += 1;
    });
    const openAsk = async () => {
      await freshLoad(agrim, '/network', () => agrim.role('textbox', 'Search your network').count());
      await search(agrim, 'fundraising');
      await agrim.tap(agrim.button('Ask Sam'), 'Ask Sam');
      await dialog(agrim).first().waitFor({ timeout: 8000 });
    };
    await step('F24: with 5 asks waiting the Ask popup says so and Send is disabled', { who: [agrim] }, async () => {
      await fakeStatus(agrim, { open_count: 5, daily_count: 5 });
      await openAsk();
      expect(await agrim.waitSeen("You're waiting on 5 asks. Stop waiting on one to ask again.", 8000), 'no line');
      const send = inDialog(agrim, 'Send to Sam');
      expect((await send.getAttribute('aria-disabled')) === 'true', 'Send is enabled');
      await send.click({ force: true }).catch(() => {});
      await sleep(800);
      expect(creates === 0, `${creates} create_intro_request calls`);
      await R.shot(agrim.page, 'limits-open');
    });
    await step('F24: at the daily limit the popup says "You\'ve reached today\'s limit. Try again tomorrow." and Send is disabled', { who: [agrim] }, async () => {
      await fakeStatus(agrim, { open_count: 1, daily_count: 10, daily_free_at: new Date(Date.now() + 2 * 3600000).toISOString() });
      await openAsk();
      expect(await agrim.waitSeen("You've reached today's limit. Try again tomorrow.", 8000), 'no line');
      expect((await inDialog(agrim, 'Send to Sam').getAttribute('aria-disabled')) === 'true', 'Send is enabled');
      await R.shot(agrim.page, 'limits-daily');
    });
    await step('F24: the daily line goes by itself when daily_free_at passes, and Send comes back', { who: [agrim] }, async () => {
      await fakeStatus(agrim, { open_count: 1, daily_count: 10, daily_free_at: new Date(Date.now() + 25000).toISOString() });
      await openAsk();
      expect(await agrim.waitSeen("You've reached today's limit. Try again tomorrow.", 8000), 'no line');
      expect(await agrim.waitGone("You've reached today's limit. Try again tomorrow.", 40000), 'the line stays after daily_free_at');
      expect((await inDialog(agrim, 'Send to Sam').getAttribute('aria-disabled')) !== 'true', 'Send stays disabled');
      expect(creates === 0, `${creates} create_intro_request calls`);
    });
    await agrim.page.unroute(STATUS_ROUTE).catch(() => {});
  }
  await stopAgrim?.close();

  // ── introduce ─────────────────────────────────────────────────────────────────────────
  if (runs('introduce')) {
    const W = `r08v${tag}`;
    seed(W, ['--connected', '--four']);
    const A = await session(env, email(W, 'agrim'), PASSWORD);
    const S = await session(env, email(W, 'sam'), PASSWORD);
    const P = await session(env, email(W, 'priya'), PASSWORD);
    const V = await session(env, email(W, 'ravi'), PASSWORD);
    const agrim = await person(browser, W, 'agrim', 'Agrim', { record: true });
    const sam = await person(browser, W, 'sam', 'Sam');
    const priya = await person(browser, W, 'priya', 'Priya');
    const ravi = await person(browser, W, 'ravi', 'Ravi');
    const state = {};
    await step('speaking an ask fills the field (speech stand-in, no microphone)', { who: [agrim], key: 'v-speech' }, async () => {
      await assertNoRealMic(agrim.page);
      await openSamProfile(agrim, S.userId, () => agrim.button('Ask Sam for help').count());
      await agrim.tap(agrim.button('Ask Sam for help'), 'Ask Sam for help');
      await dialog(agrim).first().waitFor({ timeout: 8000 });
      const mic = inDialog(agrim, 'Dictate');
      expect((await mic.count()) === 1, 'no Dictate button in the ask field');
      await agrim.tap(mic, 'Dictate');
      expect(await waitFor(async () => (await inDialog(agrim, 'Stop dictation').count()) === 1, { timeout: 5000 }), 'did not start listening');
      await agrim.page.evaluate(() => window.__speech.say('someone who knows fundraising for a seed round', true));
      await sleep(300);
      await agrim.tap(inDialog(agrim, 'Stop dictation'), 'Stop dictation');
      const field = dialog(agrim).getByRole('textbox');
      expect(await waitFor(async () => /fundraising for a seed round/i.test(await field.inputValue()), { timeout: 8000 }), `field "${await field.inputValue()}"`);
      const send = inDialog(agrim, 'Send to Sam');
      expect(await waitFor(async () => (await send.getAttribute('aria-disabled')) !== 'true', { timeout: 10000 }), 'Send stays disabled');
      const starts = await agrim.page.evaluate(() => window.__speech.starts.length);
      await R.shot(agrim.page, 'introduce-agrim-ask-spoken');
      await agrim.tap(send, 'Send to Sam');
      expect(await waitFor(async () => agrim.path() === '/inbox', { timeout: 10000 }), `not on Inbox: ${agrim.path()}`);
      state.r1 = (await call(env, A, 'get_inbox')).find((r) => r.role === 'requester' && r.status === 'waiting');
      expect(state.r1, 'no waiting request after Send');
      return `recognizer starts: ${starts}; ask sent: "${state.r1?.message}"`;
    });
    await step('F26: Sam picks Priya, adds Ravi, and writes each a note', { needs: ['v-speech'], who: [sam], key: 'v-intro' }, async () => {
      await sam.goto('/inbox?segment=requests', { ready: () => sam.seen('Agrim asks you') });
      await openPick(sam);
      await candidate(sam, 'Priya').first().waitFor({ timeout: 10000 });
      await R.shot(sam.page, 'introduce-sam-people');
      await sam.tap(candidate(sam, 'Priya'), 'Priya');
      expect(await sam.waitSeen('Introduce Agrim to Priya?', 8000), 'no confirm for Priya');
      await sam.tap(inDialog(sam, 'Add another'), 'Add another');
      expect(await waitFor(async () => (await sam.dialogs()) === 0, { timeout: 5000 }), 'the confirm stays over the list');
      await sam.tap(candidate(sam, 'Ravi'), 'Ravi');
      expect(await sam.waitSeen('Introduce Agrim to Priya and Ravi?', 8000), 'no confirm title');
      expect(await sam.seen('Each sees only your note to them and what Agrim wrote. Every yes opens its own chat for three. If not, nobody is told.'), 'it does not say what they see');
      const np = dialog(sam).getByRole('textbox', { name: 'Your note to Priya, drafted for you. Edit it freely.', exact: true });
      const nr = dialog(sam).getByRole('textbox', { name: 'Your note to Ravi, drafted for you. Edit it freely.', exact: true });
      expect(await waitFor(async () => (await np.inputValue()).length > 0 && (await nr.inputValue()).length > 0, { timeout: 8000 }), 'notes empty');
      await nr.fill('Ravi, Agrim is raising soon; worth a chat.');
      state.notes = { priya: await np.inputValue(), ravi: await nr.inputValue() };
      await sleep(800); // the popup's entrance
      await R.shot(sam.page, 'introduce-sam-two-notes');
      await sam.tap(inDialog(sam, 'Introduce Agrim'), 'confirm');
      expect(await sam.waitGone('Agrim asks you', 10000), 'the card stays');
      expect(await sam.waitSeen('Waiting for Priya and Ravi', 10000), 'the ask is not under "You introduced"');
      // The card leaves at once (the answer is queued); the server has it a moment later.
      let mine;
      const sent = await waitFor(async () => {
        mine = (await call(env, S, 'get_inbox')).find((r) => r.id === state.r1.id);
        return mine?.targets?.length === 2;
      }, { timeout: 10000 });
      expect(sent, `targets ${JSON.stringify(mine?.targets)}`);
    });
    await step('F26: Priya and Ravi each see only their own introduction and note', { needs: ['v-intro'], who: [priya, ravi], key: 'v-cards' }, async () => {
      await priya.goto('/inbox?segment=requests', { ready: () => priya.seen('Sam wants you to meet Agrim') });
      await ravi.goto('/inbox?segment=requests', { ready: () => ravi.seen('Sam wants you to meet Agrim') });
      expect(await priya.seen(state.notes.priya), 'Priya\'s note missing');
      expect(await ravi.seen(state.notes.ravi), 'Ravi\'s note missing');
      const pr = await leaks(priya, 'Ravi', V.userId);
      const rp = await leaks(ravi, 'Priya', P.userId);
      expect(pr.length === 0 && rp.length === 0, `Priya sees Ravi: ${pr}; Ravi sees Priya: ${rp}`);
    });
    await step('F26: Priya says yes (chat opens), Ravi says "Not now" (confirm)', { needs: ['v-cards'], who: [priya, ravi], key: 'v-answer' }, async () => {
      await priya.tap(priya.button('Meet Agrim'), 'Meet Agrim');
      expect(await waitFor(async () => priya.path().startsWith('/chat/'), { timeout: 15000 }), `no chat: ${priya.path()}`);
      await ravi.tap(ravi.button('Not now'), 'Not now');
      await dialog(ravi).first().waitFor({ timeout: 8000 });
      await ravi.tap(inDialog(ravi, 'Skip'), 'confirm Skip');
      expect(await ravi.waitGone('Sam wants you to meet Agrim', 10000), 'Ravi\'s card stays');
    });
    await step('F26: Agrim sees who he met and one group chat, and nothing of Ravi anywhere', { needs: ['v-answer'], who: [agrim] }, async () => {
      await freshLoad(agrim, '/inbox?segment=requests', () => agrim.seen('You asked'));
      await hearNews(agrim);
      const rows = await waitFor(async () => {
        const r = await myRows(agrim);
        return r.length === 1 && /Sam introduced you to Priya/.test(r[0].text) ? r : null;
      }, { timeout: 15000 });
      expect(rows, `rows ${JSON.stringify(await myRows(agrim))}`);
      await R.shot(agrim.page, 'introduce-agrim-yes');
      const chats = await call(env, A, 'get_chats');
      const groups = chats.filter((c) => c.kind === 'group' || c.type === 'group' || (c.members?.length ?? 0) > 1);
      await agrim.goto('/inbox?segment=chats', { ready: () => agrim.page.getByRole('tablist', { name: 'Inbox', exact: true }).count() });
      await sleep(2500);
      await R.shot(agrim.page, 'introduce-agrim-chats');
      const found = await leaks(agrim, 'Ravi', V.userId);
      expect(found.length === 0, found.join(' | '));
      expect(chats.length === 1, `get_chats: ${chats.length} chats (${JSON.stringify(groups).slice(0, 200)})`);
      return `received ${agrim.received.length} responses and frames; no "Ravi" and no Ravi id`;
    });
    await step('F26: Sam reads Priya\'s yes, and still waits for Ravi: a "Not now" is not told', { needs: ['v-answer'], who: [sam] }, async () => {
      await freshLoad(sam, '/inbox?segment=requests', () => sam.seen('You introduced'));
      await hearNews(sam);
      expect(await sam.waitSeen('Priya said yes. Waiting for Ravi.', 10000), 'no such line under "You introduced"');
      const text = (await sam.bodyText()).replace(/\s+/g, ' ');
      await R.shot(sam.page, 'introduce-sam-after');
      expect(!/Ravi (said|passed|is not)|not now|closed/i.test(text), `Sam reads: ${text.slice(0, 400)}`);
      const row = (await call(env, S, 'get_inbox')).find((r) => r.id === state.r1.id);
      const status = Object.fromEntries(row.targets.map((t) => [t.person.first_name, t.status]));
      expect(status.Priya === 'accepted' && status.Ravi === 'waiting', `targets ${JSON.stringify(status)}`);
      return `targets ${JSON.stringify(status)}`;
    });
    await step('F25: the server refuses to stop an answered ask; its row opens the chat, not a popup', { needs: ['v-answer'], who: [agrim] }, async () => {
      const code = await refusal(env, A, 'cancel_intro_request', { p_request: state.r1.id });
      expect(code === 'not_allowed', `cancel: ${code}`);
      const inbox = await call(env, A, 'get_inbox');
      const conv = inbox.find((r) => r.id === state.r1.id)?.conversation_id;
      await agrim.goto('/inbox?segment=requests', { ready: () => agrim.seen('You asked') });
      await agrim.tap(agrim.page.getByRole('button', { name: /^Sam introduced you to Priya/ }), 'row');
      expect(await waitFor(async () => agrim.path() === `/chat/${conv}`, { timeout: 10000 }), `at ${agrim.path()}, want /chat/${conv}`);
    });
    const extra = {};
    await step('F26: three more people meet Sam; with three picked there is no fourth; one can be taken out', { needs: ['v-answer'], who: [sam], key: 'v-four' }, async () => {
      const add = [
        ['mina', 'Mina'],
        ['theo', 'Theo'],
        ['jun', 'Jun'],
      ];
      for (const [key, first] of add) {
        extra[key] = await signUp(env, email(W, `${key}${tag}`), PASSWORD, { first_name: first, bio: 'Angel investor in Toronto.', tags: ['angel-investing'], avatar: 5 });
        await meet(env, S, extra[key]);
      }
      await freeToAsk(env, A, S.userId);
      state.r2 = await call(env, A, 'create_intro_request', { p_mutual: S.userId, p_message: 'Hi Sam, could you introduce me to an angel investor? Fundraising advice welcome too.', p_tags: [] });
      await freshLoad(sam, '/inbox?segment=requests', () => sam.seen('Agrim asks you'));
      await hearNews(sam); // the three he just met
      await openPick(sam);
      for (const n of ['Ravi', 'Mina', 'Theo', 'Jun']) await candidate(sam, n).first().waitFor({ timeout: 10000 });
      for (const n of ['Ravi', 'Mina', 'Theo']) {
        await sam.tap(candidate(sam, n), n);
        await dialog(sam).first().waitFor({ timeout: 8000 });
        if (n !== 'Theo') {
          await sam.tap(inDialog(sam, 'Add another'), 'Add another');
          await waitFor(async () => (await sam.dialogs()) === 0, { timeout: 5000 });
        }
      }
      expect(await sam.waitSeen('Introduce Agrim to Ravi, Mina and Theo?', 8000), 'no confirm for three');
      expect((await inDialog(sam, 'Add another').count()) === 0, '"Add another" with three picked');
      await sleep(500);
      await R.shot(sam.page, 'introduce-sam-three');
      await sam.tap(dialog(sam).getByRole('button', { name: /^Remove Ravi/ }), 'Remove Ravi');
      expect(await sam.waitSeen('Introduce Agrim to Mina and Theo?', 8000), 'no confirm for Mina and Theo');
      await sam.tap(inDialog(sam, 'Introduce Agrim'), 'confirm');
      expect(await sam.waitGone('Agrim asks you', 10000), 'the card stays');
    });
    await step('F26: both accept: Agrim has two separate new group chats, neither target sees the other, the row opens the newest', { needs: ['v-four'], who: [agrim] }, async () => {
      // The card goes as soon as Sam confirms; the introduction itself is a queued action still in flight.
      const reached = () => Promise.all([extra.mina, extra.theo].map(async (t) => (await call(env, t, 'get_inbox')).some((r) => r.id === state.r2)));
      expect(await waitFor(async () => (await reached()).every(Boolean), { timeout: 15000 }), 'the introduction did not reach Mina and Theo');
      const a = await call(env, extra.mina, 'respond_to_intro', { p_request: state.r2, p_accept: true });
      await sleep(1500);
      const b = await call(env, extra.theo, 'respond_to_intro', { p_request: state.r2, p_accept: true });
      expect(a.conversation_id && b.conversation_id && a.conversation_id !== b.conversation_id, `chats ${JSON.stringify([a, b])}`);
      const mina = JSON.stringify([await call(env, extra.mina, 'get_inbox'), await call(env, extra.mina, 'get_chats'), await call(env, extra.mina, 'get_chat', { p_conversation: a.conversation_id }).catch((e) => String(e.message))]);
      const theo = JSON.stringify([await call(env, extra.theo, 'get_inbox'), await call(env, extra.theo, 'get_chats'), await call(env, extra.theo, 'get_chat', { p_conversation: b.conversation_id }).catch((e) => String(e.message))]);
      expect(!mina.includes('Theo') && !mina.includes(extra.theo.userId), 'Mina sees Theo');
      expect(!theo.includes('Mina') && !theo.includes(extra.mina.userId), 'Theo sees Mina');
      const chats = await call(env, A, 'get_chats');
      expect(chats.length === 3, `Agrim has ${chats.length} chats`);
      await freshLoad(agrim, '/inbox?segment=requests', () => agrim.seen('You asked'));
      await hearNews(agrim);
      const row = agrim.page.getByRole('button', { name: /^Sam introduced you to .*An angel investor\?/ });
      await row.first().waitFor({ timeout: 10000 });
      await agrim.tap(row, 'row');
      expect(await waitFor(async () => agrim.path() === `/chat/${b.conversation_id}`, { timeout: 10000 }), `at ${agrim.path()}, want Theo's chat /chat/${b.conversation_id}`);
      await R.shot(agrim.page, 'introduce-agrim-newest-chat');
      await agrim.goto('/inbox?segment=chats', { ready: () => agrim.page.getByRole('tablist', { name: 'Inbox', exact: true }).count() });
      await sleep(2500);
      await R.shot(agrim.page, 'introduce-agrim-three-chats');
    });
    for (const p of [agrim, sam, priya, ravi]) await p.close();
  }

  // ── layout: two engines, three sizes, light and dark ──────────────────────────────────
  if (runs('layout')) {
    const W = `r08m${tag}`;
    seed(W, ['--connected', '--four']);
    const A = await session(env, email(W, 'agrim'), PASSWORD);
    const S = await session(env, email(W, 'sam'), PASSWORD);
    const P = await session(env, email(W, 'priya'), PASSWORD);
    const V = await session(env, email(W, 'ravi'), PASSWORD);
    const r1 = await call(env, A, 'create_intro_request', {
      p_mutual: S.userId,
      p_message: 'Hi Sam, could you introduce me to someone who has raised a seed round? Happy to share more about what I am building.',
      p_tags: ['fundraising'],
    });
    await call(env, S, 'submit_vouch', { p_request: r1, p_targets: [{ target: P.userId, note: 'Priya, meet Agrim. He is raising soon.' }, { target: V.userId, note: 'Ravi, meet Agrim. Worth a coffee.' }] });
    await call(env, V, 'respond_to_intro', { p_request: r1, p_accept: false });
    await call(env, A, 'create_intro_request', { p_mutual: S.userId, p_message: 'Hi Sam, could you introduce me to someone who knows fundraising in Toronto?', p_tags: [] });
    // Sign in once per engine; each window then starts from that saved session.
    const engines = { chromium: browser };
    // WebKit only where Playwright has it (`npx playwright install webkit`).
    const safari = await webkit.launch().catch(() => null);
    if (safari) engines.webkit = safari;
    else R.note('WebKit is not installed: layout runs in Chromium only');
    const saved = {};
    for (const [name, b] of Object.entries(engines)) {
      for (const key of ['agrim', 'sam']) {
        const p = await person(b, W, key, key === 'agrim' ? 'Agrim' : 'Sam');
        saved[`${name}-${key}`] = await p.ctx.storageState();
        await p.close();
      }
    }
    // The widest cooldown clock: the next 12:40 (AM or PM) still ahead.
    const next1240 = (() => {
      const d = new Date();
      d.setSeconds(0, 0);
      for (let i = 0; i < 48; i++) {
        const c = new Date(d.getTime() + i * 3600000);
        c.setMinutes(39, 30, 0);
        if (c.getHours() % 12 === 0 && c.getTime() > Date.now() + 120000) return c.toISOString();
      }
      return null;
    })();
    /**
     * The open popup's chain (its three discs and two links): drawn at full size (links 28px,
     * not squeezed), inside the card's 24px padding, and its gap to the close button when the
     * two are level (gap null: no close button).
     */
    const chainFit = (page) =>
      page.evaluate(() => {
        const chain = [...document.querySelectorAll('[role="dialog"] [role="img"]')].find((e) => e.getClientRects().length > 0 && /^You, then /.test(e.getAttribute('aria-label') ?? ''));
        if (!chain) return { ok: false, why: 'no chain' };
        const dialog = chain.closest('[role="dialog"]');
        const card = dialog.getBoundingClientRect();
        const parts = [...chain.children].map((k) => k.getBoundingClientRect());
        const left = Math.min(...parts.map((k) => k.left));
        const right = Math.max(...parts.map((k) => k.right));
        const top = Math.min(...parts.map((k) => k.top));
        const bottom = Math.max(...parts.map((k) => k.bottom));
        const links = parts.filter((_, i) => i % 2 === 1).map((k) => Math.round(k.width * 10) / 10);
        const close = [...dialog.querySelectorAll('[aria-label="Close"]')].find((e) => Math.round(e.getBoundingClientRect().width) === 40);
        const x = close?.getBoundingClientRect();
        const level = x ? x.top < bottom && x.bottom > top : false;
        const gap = x ? Math.round((x.left - right) * 10) / 10 : null;
        const inside = left >= card.left + 23.5 && right <= card.right - 23.5;
        const full = links.length === 2 && links.every((w) => w === 28);
        return { ok: inside && full && (!level || gap >= 0), inside, full, gap, links, discs: Math.round(parts[0]?.width ?? 0), right: Math.round(right), card: [Math.round(card.left), Math.round(card.right)] };
      });
    /** The element's box stays inside the window, and its text is not cut. */
    const fits = (loc) =>
      loc.first().evaluate((el) => {
        const r = el.getBoundingClientRect();
        const cut = [...el.querySelectorAll('*')].some((n) => n.children.length === 0 && n.scrollWidth > n.clientWidth + 1);
        return { ok: r.left >= 0 && r.right <= window.innerWidth + 0.5 && !cut, left: r.left, right: r.right, width: window.innerWidth, cut };
      });
    for (const [engine, b] of Object.entries(engines)) {
      for (const [w, h] of [
        [320, 568],
        [375, 667],
        [390, 844],
      ]) {
        for (const dark of [false, true]) {
          const where = `${engine} ${w}x${h} ${dark ? 'dark' : 'light'}`;
          const shotName = (n) => `layout-${engine}-${w}-${dark ? 'dark' : 'light'}-${n}`;
          const agrim = await person(b, W, 'agrim', 'Agrim', { storageState: saved[`${engine}-agrim`], viewport: { width: w, height: h }, dark });
          const sam = await person(b, W, 'sam', 'Sam', { storageState: saved[`${engine}-sam`], viewport: { width: w, height: h }, dark });
          await step(`layout ${where}: Asked pill, the opened ask and its confirm`, { who: [agrim] }, async () => {
            expect(await searchFundraising(agrim, () => agrim.button('Asked Sam').count()), 'no "Asked Sam"');
            const fit = await fits(agrim.button('Asked Sam'));
            await R.shot(agrim.page, shotName('search-asked'));
            expect(fit.ok, `pill ${JSON.stringify(fit)}`);
            await agrim.tap(agrim.button('Asked Sam'), 'Asked');
            await dialog(agrim).first().waitFor({ timeout: 8000 });
            await sleep(600);
            const requestChain = await chainFit(agrim.page);
            await R.shot(agrim.page, shotName('request-popup'));
            await agrim.tap(inDialog(agrim, 'Stop waiting'), 'Stop waiting');
            await agrim.waitSeen('Stop waiting for Sam?', 5000);
            await sleep(400);
            await R.shot(agrim.page, shotName('request-confirm'));
            await agrim.tap(inDialog(agrim, 'Keep waiting'), 'Keep waiting');
            expect(await agrim.waitSeen('You asked Sam', 5000), '"Keep waiting" did not go back');
            await agrim.tap(inDialog(agrim, 'Close'), 'Close');
            expect(requestChain.ok, `request popup chain ${JSON.stringify(requestChain)}`);
          });
          await step(`layout ${where}: "Ask again at 12:40" fits in search and on Sam's page`, { who: [agrim] }, async () => {
            await fakeStatus(agrim, { mutuals: [{ mutual_id: S.userId, open_request_id: null, cooldown_until: next1240 }] });
            await freshLoad(agrim, '/network', () => agrim.role('textbox', 'Search your network').count());
            await search(agrim, 'fundraising');
            const pill = agrim.page.getByRole('button', { name: /^Ask Sam again at 12:40/ }).filter({ visible: true });
            await pill.first().waitFor({ timeout: 10000 });
            const a = await fits(pill);
            // The name keeps one line: the pill never squeezes the text column (it moves under it instead).
            const nameHeight = await agrim.page
              .getByText('Sam', { exact: true })
              .filter({ visible: true })
              .first()
              .evaluate((el) => el.getBoundingClientRect().height);
            await R.shot(agrim.page, shotName('search-cooldown'));
            expect(nameHeight < 32, `the name "Sam" takes ${nameHeight}px: squeezed by the pill`);
            await openSamProfile(agrim, S.userId, () => pill.count());
            const b2 = await fits(pill);
            await R.shot(agrim.page, shotName('profile-cooldown'));
            expect(a.ok && b2.ok, `search ${JSON.stringify(a)}, profile ${JSON.stringify(b2)}`);
          });
          await step(`layout ${where}: the Ask popup, empty and written`, { who: [agrim] }, async () => {
            await fakeStatus(agrim, {});
            await freshLoad(agrim, `/person/${S.userId}`, () => agrim.button('Ask Sam for help').count());
            await agrim.tap(agrim.button('Ask Sam for help'), 'Ask Sam for help');
            const example = inDialog(agrim, 'Could you look at my landing page?');
            await example.waitFor({ timeout: 10000 });
            await sleep(500);
            const fit = await fits(example);
            const askChain = await chainFit(agrim.page);
            await R.shot(agrim.page, shotName('ask-empty'));
            await agrim.tap(example, 'an example');
            await sleep(300);
            const send = await fits(inDialog(agrim, 'Send to Sam'));
            await R.shot(agrim.page, shotName('ask-written'));
            await agrim.page.keyboard.press('Escape');
            expect(fit.ok && send.ok, `example ${JSON.stringify(fit)}, Send ${JSON.stringify(send)}`);
            // The close button never sits on the chain's "?".
            expect(askChain.ok && askChain.gap !== null && askChain.gap >= 0, `Ask popup chain ${JSON.stringify(askChain)}`);
            await agrim.page.unroute(STATUS_ROUTE).catch(() => {});
          });
          await step(`layout ${where}: my asks`, { who: [agrim] }, async () => {
            await agrim.goto('/inbox?segment=requests', { ready: () => agrim.seen('You asked') });
            await waitFor(async () => (await myRows(agrim)).length === 2, { timeout: 10000 });
            const rows = agrim.page.getByRole('button', { name: /^You asked Sam\./ }).filter({ visible: true });
            const fit = await fits(rows);
            const broken = await brokenWords(agrim.page);
            await R.shot(agrim.page, shotName('inbox-rows'));
            expect(fit.right <= w + 0.5, `row ${JSON.stringify(fit)}`);
            // The row starts with the ask itself, not with "Could you introduce me to".
            const asks = await agrim.page.getByRole('button', { name: /^You asked Sam\. Someone who / }).filter({ visible: true }).count();
            expect(asks === 2, `${asks} of 2 rows start with the ask`);
            expect(broken.length === 0, `words broken inside: ${broken.join(' / ')}`);
          });
          await step(`layout ${where}: Sam's card, the people, the confirm with two notes, what he introduced`, { who: [sam] }, async () => {
            await sam.goto('/inbox?segment=requests', { ready: () => sam.seen('Agrim asks you') });
            await sam.button('Introduce someone').first().waitFor({ timeout: 10000 });
            const answers = await Promise.all(['Introduce someone', 'I can help', 'Pass'].map((n) => fits(sam.button(n))));
            const broken = await brokenWords(sam.page);
            expect(await sam.seen('Waiting for Priya and Ravi'), 'the introduction before it is not under "You introduced"');
            await R.shot(sam.page, shotName('card'));
            await openPick(sam);
            await candidate(sam, 'Priya').first().waitFor({ timeout: 10000 });
            await sleep(400);
            const people = await fits(candidate(sam, 'Priya'));
            broken.push(...(await brokenWords(sam.page)));
            await R.shot(sam.page, shotName('people'));
            await sam.tap(candidate(sam, 'Priya'), 'Priya');
            await dialog(sam).first().waitFor({ timeout: 8000 });
            await sam.tap(inDialog(sam, 'Add another'), 'Add another');
            await waitFor(async () => (await sam.dialogs()) === 0, { timeout: 5000 });
            await sam.tap(candidate(sam, 'Ravi'), 'Ravi');
            await sam.waitSeen('Introduce Agrim to Priya and Ravi?', 8000);
            await sleep(800);
            const confirm = await fits(inDialog(sam, 'Introduce Agrim'));
            await R.shot(sam.page, shotName('introduce-confirm'));
            await sam.tap(inDialog(sam, 'Close'), 'Close');
            // A person's tags may end in "..."; the row itself stays inside.
            expect(answers.every((f) => f.ok) && people.left >= 0 && people.right <= w && confirm.ok, `answers ${JSON.stringify(answers)}, person ${JSON.stringify(people)}, confirm ${JSON.stringify(confirm)}`);
            expect(broken.length === 0, `words broken inside: ${broken.join(' / ')}`);
          });
          await agrim.close();
          await sam.close();
        }
      }
    }
    await safari?.close();
  }
} catch (e) {
  R.record('run', false, e?.stack ?? String(e));
} finally {
  await browser.close().catch(() => {});
  const ok = R.finish();
  process.exit(ok ? 0 : 1);
}
