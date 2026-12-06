// Asks and requests in real browsers (fixes F15, F23 to F27; brief 08), through the UI, with
// the server checked behind it.
//
//   node tests/e2e/asks.mjs [--base=http://localhost:8081] [--out=<dir>] [--only=sort,cancel,vouch,limits,layout]
//
// sort    (world r08s…, --connected) Agrim has 6 requests to Sam, asked minutes apart, in
//         mixed states (two waiting for Sam, one vouched and waiting, one accepted, one
//         passed, one ignored). "Your requests" reads Waiting, then Accepted, then Closed,
//         newest first in each, the same as get_inbox, with the right time captions, after a
//         reload and after a load with no cached data. Sam's Past requests: newest first
//         under "December". Two of Agrim's closed requests moved 8 days back: Past requests,
//         newest first, under the right month. F15: the segments read Chats, Requests.
// cancel  (world r08c…, --connected --limits: the real limits) Agrim asks Sam from search;
//         the pill turns into "Asked" (search and profile) and opens the request popup; the
//         server refuses a second open ask, and a cancel from Sam or Priya. Agrim cancels
//         from Inbox (taps counted); Sam's card goes with no sign; the pill reads "Ask again
//         at H:MM", disabled, with the full time as its label, matching get_ask_status; the
//         server refuses the ask (ask_cooldown). Then (times moved past the cooldown) Agrim
//         asks from Sam's profile (no chips: Sam can introduce him to one person), Sam
//         vouches for Priya, Agrim cancels from the profile's "Asked", Priya's card goes with
//         no sign and her Inbox dot goes.
// vouch   (world r08v…, --connected --four) From Sam's profile: 3 tag-based chips (AI off),
//         then an ask spoken into the field (the browser's speech recognizer is a stand-in:
//         no microphone opens) and its draft. A profile ask has no tags, so the server
//         matches candidates on its words: the asks here name a topic both Priya and Ravi
//         hold. Sam picks Priya and Ravi, "Vouch for Agrim (2)",
//         two notes, confirm. Each sees only their own introduction. Priya accepts, Ravi
//         ignores: Agrim sees Accepted and one group chat, and "Ravi" is nowhere in his DOM,
//         storage or received data. Sam's Past row names both with their own status. The
//         server refuses to cancel the accepted request; its row opens the chat. Then three
//         more people meet Sam: a 4th pick shows "Pick up to 3"; two accept: Agrim has two
//         separate new group chats, neither target sees the other, and the request row opens
//         the newest chat.
// limits  (the cancel world's Agrim; get_ask_status answered by the test) The Ask popup at
//         5 open requests and at the daily limit: the line, and Send disabled; the daily line
//         goes by itself when daily_free_at passes.
// layout  (world r08m…, --connected --four) Chromium and WebKit at 320x568, 375x667 and
//         390x844, light and dark: screenshots of the Asked pill, the request popup and its
//         confirm, the "Ask again at 12:40" pill (search and profile), the profile Ask popup
//         with its chips and its draft, the Inbox rows, Sam's card with two picked, the
//         two-note confirm and the Past row; the pills and chips stay inside the window.
//         Brief 10: each request row's title keeps one line, its preview shows "Someone who
//         knows fundraising" whole, and the time and status never overlap the text; the Ask
//         popup's chain never touches its close button, and the request popup's chain stays
//         inside the card; Sam's Past row reads "You vouched for Agrim" over "Priya:
//         Waiting. Ravi: Closed." in full.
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

/** The rows of my own requests, in screen order: { label, text }. */
function myRows(p) {
  return p.page
    .getByRole('button', { name: /^You asked / })
    .filter({ visible: true })
    .evaluateAll((els) => els.map((e) => ({ label: e.getAttribute('aria-label'), text: e.innerText.replace(/\s+/g, ' ').trim() })));
}

/** Forget every cached query and load `url` again (the persister writes at most once a second). */
async function freshLoad(p, url, ready) {
  await sleep(1200);
  await p.page.evaluate((k) => localStorage.removeItem(k), QUERY_CACHE_KEY).catch(() => {});
  await p.goto(url, { ready });
}

/** What the app shows for a time, computed here from the rules (not from the app's code). */
function expectedTimes(p, isoList) {
  return p.page.evaluate((list) => {
    const dayOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
    const now = new Date();
    return list.map((iso) => {
      const d = new Date(iso);
      const days = Math.round((dayOf(now) - dayOf(d)) / 86400000);
      if (days <= 0) return `${d.getHours() % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`;
      if (days < 7) return d.toLocaleDateString('en-US', { weekday: 'short' });
      return d.toLocaleDateString('en-US', d.getFullYear() === now.getFullYear() ? { month: 'short', day: 'numeric' } : { month: 'short', day: 'numeric', year: 'numeric' });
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

/** A get_ask_status answered by the test: open_count, daily_count, daily_free_at, mutuals. */
/**
 * Words broken inside themselves (a line that starts in the middle of a word, like
 * "Fundraising" / ", Venture") in the card that holds the Vouch toggles. [] when none.
 */
function brokenWords(page) {
  return page.evaluate(() => {
    const boxes = [...document.querySelectorAll('[role="checkbox"]')].filter((b) => b.getClientRects().length > 0);
    if (boxes.length === 0) return ['no toggles'];
    let card = boxes[0];
    while (card && !boxes.every((b) => card.contains(b))) card = card.parentElement;
    const out = [];
    const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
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

let cancelAgrim = null; // the limits run reuses the cancel world's Agrim
let cancelSamId = null;

try {
  // ── sort (F27, F15) ───────────────────────────────────────────────────────────────────
  if (runs('sort')) {
    const W = `r08s${tag}`;
    seed(W, ['--connected']);
    const A = await session(env, email(W, 'agrim'), PASSWORD);
    const S = await session(env, email(W, 'sam'), PASSWORD);
    const P = await session(env, email(W, 'priya'), PASSWORD);
    const ask = {};
    const tagsFor = ['fundraising', 'hiring', 'design', 'climate', 'ceramics', 'legal'];
    await step('sort: 6 requests to Sam in mixed states (server functions)', { key: 'sort-setup' }, async () => {
      for (let n = 1; n <= 6; n++) {
        ask[n] = await call(env, A, 'create_intro_request', { p_mutual: S.userId, p_message: `Hi Sam, sort check ${n}`, p_tags: [tagsFor[n - 1]] });
      }
      const vouch = (n) => call(env, S, 'submit_vouch', { p_request: ask[n], p_targets: [{ target: P.userId, note: 'Priya, meet Agrim.' }] });
      await call(env, S, 'pass_on_request', { p_request: ask[1] });
      await vouch(3);
      await call(env, P, 'respond_to_intro', { p_request: ask[3], p_accept: false });
      await vouch(4);
      await vouch(5);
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
    // Waiting (newest first: 4, 6, 2), Accepted (5), Closed (1, 3).
    const WANT = [4, 6, 2, 5, 1, 3];
    let agrim = null;
    const order = async () => (await myRows(agrim)).map((r) => Number(/sort check (\d)/i.exec(r.text)?.[1] ?? 0));
    await step('sort: "Your requests" reads Waiting, Accepted, Closed, newest first in each, as get_inbox sends it', { needs: ['sort-setup'], key: 'sort-ui' }, async () => {
      agrim = await person(browser, W, 'agrim', 'Agrim');
      await agrim.goto('/inbox?segment=requests', { ready: () => agrim.seen('Your requests') });
      const got = await waitFor(async () => {
        const o = await order();
        return o.length === 6 ? o : null;
      }, { timeout: 15000 });
      await R.shot(agrim.page, 'sort-agrim-your-requests');
      const server = (await call(env, A, 'get_inbox')).filter((r) => r.role === 'requester').map((r) => Number(r.message.slice(-1)));
      expect(JSON.stringify(got) === JSON.stringify(WANT), `screen ${JSON.stringify(got)}, want ${JSON.stringify(WANT)}`);
      expect(JSON.stringify(server) === JSON.stringify(WANT), `get_inbox ${JSON.stringify(server)}`);
      const rows = await myRows(agrim);
      const status = rows.map((r) => /\b(Waiting|Accepted|Closed)\b/.exec(r.text)?.[1]);
      expect(status.join(',') === 'Waiting,Waiting,Waiting,Accepted,Closed,Closed', `pills ${status}`);
      return rows.map((r) => r.text).join(' | ');
    });
    await step('sort: each row shows the first line of its ask and its time ("9:41" today)', { needs: ['sort-ui'] }, async () => {
      const inbox = (await call(env, A, 'get_inbox')).filter((r) => r.role === 'requester');
      const want = await expectedTimes(agrim, inbox.map((r) => r.asked_at));
      const rows = await myRows(agrim);
      const bad = rows.filter((r, i) => !r.text.includes(want[i]) || !r.text.includes(`Sort check ${inbox[i].message.slice(-1)}`));
      expect(bad.length === 0, `rows ${JSON.stringify(bad)} want times ${want}`);
      return want.join(', ');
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
      if (!(await agrim.seen('Your requests'))) await agrim.tap(requests, 'Requests');
      const a = await waitFor(async () => {
        const o = await order();
        return o.length === 6 ? o : null;
      }, { timeout: 20000 });
      await freshLoad(agrim, '/inbox?segment=requests', () => agrim.seen('Your requests'));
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
    await step('sort: Sam\'s Past requests, newest first under "December" (he answered 1, 3, 4, 5)', { needs: ['sort-setup'] }, async () => {
      const sam = await person(browser, W, 'sam', 'Sam');
      try {
        await sam.goto('/inbox/past-requests', { ready: () => sam.seen('Past requests') });
        await waitFor(() => sam.seen('You passed'), { timeout: 15000 });
        await R.shot(sam.page, 'sort-sam-past');
        const text = await sam.bodyText();
        const month = new Date().toLocaleDateString('en-US', { month: 'long' });
        // 1 is "You passed"; 3, 4 and 5 read "You vouched for Agrim" over "To Priya" (frame 46),
        // told apart by their status: 3 Closed (15 min ago), 4 Waiting (30), 5 Accepted (60).
        const passed = text.indexOf('You passed');
        const vouched = [...text.matchAll(/To Priya\s+(?:\S+\s+){1,2}?(Waiting|Accepted|Closed)/g)].map((m) => [m.index, m[1]]);
        expect(text.includes(month), `no "${month}" header`);
        expect(
          passed >= 0 && vouched.length === 3 && vouched[0][0] > passed && vouched.map((v) => v[1]).join(',') === 'Closed,Waiting,Accepted',
          `passed at ${passed}, vouched ${JSON.stringify(vouched)}: ${text.replace(/\s+/g, ' ').slice(0, 400)}`,
        );
        expect(text.indexOf(month) < passed, 'the month header is not above the rows');
      } finally {
        await sam.close();
      }
    });
    await step('sort: two closed requests 8 days old leave Inbox; Past requests, newest first, under their month', { needs: ['sort-ui'] }, async () => {
      expect((await ageRequests(A.userId, 8 * 24 * 60, [ask[1], ask[3]])) === 2, 'did not move 2 requests');
      await freshLoad(agrim, '/inbox?segment=requests', () => agrim.seen('Your requests'));
      const left = await waitFor(async () => {
        const o = await order();
        return o.length === 4 ? o : null;
      }, { timeout: 15000 });
      expect(JSON.stringify(left) === '[4,6,2,5]', `Inbox now ${JSON.stringify(await order())}`);
      await agrim.goto('/inbox/past-requests', { ready: () => agrim.seen('Past requests') });
      await waitFor(() => agrim.seen('Sort check 1', { exact: false }), { timeout: 15000 });
      await R.shot(agrim.page, 'sort-agrim-past');
      const text = await agrim.bodyText();
      const asked = new Date(Date.now() - 8 * 86400000 - 5 * 60000);
      const today = new Date();
      // F27: the month we are in has no year; every other month has its year ("November 2026").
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

  // ── cancel (F24, F25) ─────────────────────────────────────────────────────────────────
  if (runs('cancel') || runs('limits')) {
    const W = `r08c${tag}`;
    seed(W, ['--connected', '--limits']);
    const A = await session(env, email(W, 'agrim'), PASSWORD);
    const S = await session(env, email(W, 'sam'), PASSWORD);
    const P = await session(env, email(W, 'priya'), PASSWORD);
    cancelSamId = S.userId;
    const agrim = await person(browser, W, 'agrim', 'Agrim');
    cancelAgrim = agrim;
    await assertNoRealMic(agrim.page);
    const state = {};
    if (runs('cancel')) {
      const sam = await person(browser, W, 'sam', 'Sam');
      const priya = await person(browser, W, 'priya', 'Priya');
      await step('cancel: Agrim asks Sam from search; Inbox shows "You asked Sam", Waiting, with the time', { who: [agrim], key: 'c-ask' }, async () => {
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
        const [want] = await expectedTimes(agrim, [mine.asked_at]);
        expect(rows[0].text.includes(want), `row "${rows[0].text}" has no time ${want}`);
        await R.shot(agrim.page, 'cancel-agrim-waiting');
        // Back on Network with no reload: the search is still open and its pill already reads Asked.
        await agrim.tap(tab(agrim, 'Network'), 'Network tab');
        expect(await waitFor(async () => (await agrim.button('Asked Sam').count()) > 0, { timeout: 8000 }), 'the open search still offers "Ask Sam" after the send');
        return rows[0].label;
      });
      await step('F24: while it is open the server refuses a second ask to Sam (ask_open); Sam and Priya cannot cancel it', { needs: ['c-ask'] }, async () => {
        const again = await refusal(env, A, 'create_intro_request', { p_mutual: S.userId, p_message: 'Hi Sam, another ask', p_tags: ['angel-investing'] });
        const bySam = await refusal(env, S, 'cancel_intro_request', { p_request: state.first.id });
        const byPriya = await refusal(env, P, 'cancel_intro_request', { p_request: state.first.id });
        expect(again === 'ask_open', `second ask: ${again}`);
        expect(bySam === 'not_allowed' && byPriya === 'not_allowed', `Sam ${bySam}, Priya ${byPriya}`);
      });
      await step('F24: the search pill reads "Asked" (label "Asked Sam"), outlined, and opens the request popup', { needs: ['c-ask'], who: [agrim], key: 'c-asked' }, async () => {
        expect(await searchFundraising(agrim, () => agrim.button('Asked Sam').count()), 'no "Asked Sam" pill');
        expect((await agrim.button('Ask Sam').count()) === 0, '"Ask Sam" still offered');
        const pill = agrim.button('Asked Sam').first();
        expect((await pill.innerText()).trim() === 'Asked', `pill text "${await pill.innerText()}"`);
        await R.shot(agrim.page, 'cancel-agrim-search-asked');
        await agrim.tap(pill, 'Asked');
        await dialog(agrim).first().waitFor({ timeout: 8000 });
        const words = (await dialog(agrim).first().innerText()).replace(/\s+/g, ' ');
        expect(words.includes('You asked Sam') && words.includes(state.first.message) && words.includes('Waiting'), `popup: ${words}`);
        expect((await inDialog(agrim, 'Cancel request').count()) === 1 && (await inDialog(agrim, 'Close').count()) === 1, `buttons: ${words}`);
        await R.shot(agrim.page, 'cancel-agrim-request-popup');
        await agrim.tap(inDialog(agrim, 'Close'), 'Close');
        expect(await waitFor(async () => (await agrim.dialogs()) === 0, { timeout: 5000 }), 'popup did not close');
      });
      await step('F24: Sam\'s profile shows "Asked" in place of "Ask Sam for help", and it opens the same popup', { needs: ['c-ask'], who: [agrim] }, async () => {
        await openSamProfile(agrim, S.userId, () => agrim.button('Asked Sam').count());
        expect((await agrim.button('Ask Sam for help').count()) === 0, '"Ask Sam for help" still offered');
        await R.shot(agrim.page, 'cancel-agrim-profile-asked');
        await agrim.tap(agrim.button('Asked Sam'), 'Asked');
        expect(await waitFor(async () => (await dialog(agrim).allInnerTexts()).join(' ').includes('You asked Sam'), { timeout: 8000 }), 'no request popup');
        await agrim.tap(inDialog(agrim, 'Close'), 'Close');
      });
      await step('F25: Agrim cancels from Inbox: Inbox, Requests, row, Cancel request, confirm; the row reads Closed', { needs: ['c-ask'], who: [agrim, sam], key: 'c-cancel' }, async () => {
        await sam.goto('/inbox?segment=requests', { ready: () => sam.seen('Agrim asks for an introduction') });
        await agrim.goto('/network', { ready: () => agrim.role('textbox', 'Search your network').count() });
        const taps = await agrim.measure('Cancel a request', async () => {
          await agrim.tap(tab(agrim, 'Inbox'), 'Inbox tab');
          await sleep(800);
          if (!(await agrim.seen('Your requests'))) {
            await agrim.tap(agrim.page.getByRole('tablist', { name: 'Inbox', exact: true }).getByRole('tab', { name: /^Requests/ }), 'Requests');
          }
          await agrim.tap(agrim.page.getByRole('button', { name: /^You asked Sam\./ }), 'row');
          await dialog(agrim).first().waitFor({ timeout: 8000 });
          await agrim.tap(inDialog(agrim, 'Cancel request'), 'Cancel request');
          expect(await agrim.waitSeen('Cancel this request?', 5000), 'no "Cancel this request?"');
          expect(await agrim.seen('Sam will only see that it closed.'), 'no "Sam will only see that it closed."');
          // Popup focusKey: the pressed button is gone, so focus goes back onto the card, and
          // Tab reaches the confirm's own buttons, never the page under the scrim.
          const inside = () => agrim.page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'));
          expect(await waitFor(inside, { timeout: 3000 }), 'focus fell out of the popup after "Cancel request"');
          await agrim.page.keyboard.press('Tab');
          const next = await agrim.page.evaluate(() => document.activeElement?.closest('[role="dialog"]') ? (document.activeElement.getAttribute('aria-label') ?? document.activeElement.textContent) : 'outside');
          expect(['Cancel request', 'Keep it'].includes(next), `Tab went to "${next}"`);
          await R.shot(agrim.page, 'cancel-agrim-confirm');
          await agrim.tap(inDialog(agrim, 'Cancel request'), 'confirm Cancel request');
        });
        expect(await waitFor(async () => (await agrim.dialogs()) === 0, { timeout: 10000 }), 'the popup did not close');
        const closed = await waitFor(async () => {
          const r = await myRows(agrim);
          return r.length === 1 && /Closed/.test(r[0].text) ? r : null;
        }, { timeout: 10000 });
        expect(closed, `rows ${JSON.stringify(await myRows(agrim))}`);
        await R.shot(agrim.page, 'cancel-agrim-closed');
        expect(taps.length <= 5, `taps ${taps.join(', ')}`);
        return `${taps.length} taps: ${taps.join(', ')} (4 when Inbox already shows Requests)`;
      });
      await step('F25: Sam\'s card goes, with no notice, popup or "cancelled"', { needs: ['c-cancel'], who: [sam] }, async () => {
        expect(await sam.waitGone('Agrim asks for an introduction', 15000), 'the card stays');
        await sleep(2000);
        const found = await noSign(sam);
        await R.shot(sam.page, 'cancel-sam-after');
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
        await R.shot(agrim.page, 'cancel-agrim-search-cooldown');
        await openSamProfile(agrim, S.userId, () => agrim.button(want.label).count());
        await R.shot(agrim.page, 'cancel-agrim-profile-cooldown');
        const code = await refusal(env, A, 'create_intro_request', { p_mutual: S.userId, p_message: 'Hi Sam, again', p_tags: ['angel-investing'] });
        expect(code === 'ask_cooldown', `server: ${code}`);
        return `${want.visible} / ${want.label} (cooldown_until ${entry.cooldown_until})`;
      });
      await step('F23: from Sam\'s profile (he can introduce Agrim to one person): the ask field, no chips; typing drafts; Send', { needs: ['c-cancel'], who: [agrim], key: 'c-ask2' }, async () => {
        expect((await freeToAsk(env, A, S.userId)) >= 1, 'nothing moved past the cooldown');
        await freshLoad(agrim, `/person/${S.userId}`, () => agrim.button('Ask Sam for help').count());
        await agrim.tap(agrim.button('Ask Sam for help'), 'Ask Sam for help');
        await dialog(agrim).first().waitFor({ timeout: 8000 });
        expect(await agrim.waitSeen('Sam picks who to introduce.', 5000), 'no count line');
        const field = dialog(agrim).getByRole('textbox', { name: 'What do you need?', exact: true });
        await field.waitFor({ timeout: 5000 });
        await sleep(3000);
        const chips = await dialog(agrim).getByRole('button', { name: /^Someone who knows / }).count();
        expect(chips === 0, `${chips} chips for a mutual who can introduce one person`);
        expect((await inDialog(agrim, 'Send to Sam').count()) === 0, 'Send shows before there is an ask');
        await field.fill('Someone who knows angel investors');
        const send = inDialog(agrim, 'Send to Sam');
        expect(await waitFor(async () => (await send.count()) > 0 && (await send.getAttribute('aria-disabled')) !== 'true', { timeout: 8000 }), 'no draft or Send');
        await R.shot(agrim.page, 'cancel-agrim-profile-ask-draft');
        await agrim.tap(send, 'Send to Sam');
        expect(await waitFor(async () => agrim.path() === '/inbox', { timeout: 10000 }), `not on Inbox: ${agrim.path()}`);
        state.second = (await call(env, A, 'get_inbox')).find((r) => r.role === 'requester' && r.status === 'waiting');
        expect(state.second && state.second.tags.length === 0, `request ${JSON.stringify(state.second)}`);
      });
      await step('F26: Sam toggles "Vouch for Priya", taps "Vouch for Agrim" and confirms', { needs: ['c-ask2'], who: [sam], key: 'c-vouch' }, async () => {
        await sam.goto('/inbox?segment=requests', { ready: () => sam.seen('Agrim asks for an introduction') });
        const toggle = sam.role('checkbox', 'Vouch for Priya');
        await toggle.first().waitFor({ timeout: 10000 });
        await sam.tap(toggle, 'Vouch toggle');
        expect(await waitFor(async () => (await toggle.first().getAttribute('aria-checked')) === 'true', { timeout: 3000 }), 'not checked');
        await sam.tap(sam.button('Vouch for Agrim'), 'Vouch for Agrim');
        expect(await sam.waitSeen('Vouch for Agrim to Priya?', 8000), 'no confirm');
        await sam.tap(inDialog(sam, 'Vouch for Agrim'), 'confirm');
        expect(await sam.waitGone('Agrim asks for an introduction', 10000), 'the card stays');
      });
      await step('F25: Agrim cancels from Sam\'s profile ("Asked", Cancel request, confirm); Priya\'s card goes with no sign and her dot goes', { needs: ['c-vouch'], who: [agrim, priya] }, async () => {
        await priya.goto('/inbox?segment=requests', { ready: () => priya.seen('Sam vouches for Agrim') });
        await R.shot(priya.page, 'cancel-priya-card');
        await openSamProfile(agrim, S.userId, () => agrim.button('Asked Sam').count());
        await agrim.tap(agrim.button('Asked Sam'), 'Asked');
        await agrim.tap(inDialog(agrim, 'Cancel request'), 'Cancel request');
        await agrim.waitSeen('Cancel this request?', 5000);
        await agrim.tap(inDialog(agrim, 'Cancel request'), 'confirm');
        expect(await waitFor(async () => (await agrim.dialogs()) === 0, { timeout: 10000 }), 'the popup did not close');
        expect(await agrim.waitSeen('Ask again at', 10000, { exact: false }), 'the profile button is not "Ask again at" after the cancel');
        expect(await priya.waitGone('Sam vouches for Agrim', 15000), 'Priya\'s card stays');
        await sleep(2000);
        const found = await noSign(priya);
        await R.shot(priya.page, 'cancel-priya-after');
        expect(found.length === 0, found.join(', '));
        await priya.tap(tab(priya, 'Network'), 'Network tab');
        expect(await waitFor(async () => !(await inboxDot(priya)), { timeout: 10000 }), 'Priya\'s Inbox dot stays');
        const r = (await call(env, A, 'get_inbox')).filter((x) => x.role === 'requester').map((x) => x.status);
        expect(r.every((s) => s === 'closed'), `Agrim's requests: ${r}`);
      });
      await sam.close();
      await priya.close();
    }
  }

  // ── limits (F24, the two lines) ───────────────────────────────────────────────────────
  if (runs('limits') && cancelAgrim) {
    const agrim = cancelAgrim;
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
    await step('F24: at 5 open requests the Ask popup says "You have 5 open requests. Cancel one to ask again." and Send is disabled', { who: [agrim] }, async () => {
      await fakeStatus(agrim, { open_count: 5, daily_count: 5 });
      await openAsk();
      expect(await agrim.waitSeen('You have 5 open requests. Cancel one to ask again.', 8000), 'no line');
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
  await cancelAgrim?.close();

  // ── vouch (F23, F26) ──────────────────────────────────────────────────────────────────
  if (runs('vouch')) {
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
    await step('F23: Ask from Sam\'s profile shows the field and 3 tag-based chips (AI off), one about fundraising', { who: [agrim], key: 'v-chips' }, async () => {
      await assertNoRealMic(agrim.page);
      await openSamProfile(agrim, S.userId, () => agrim.button('Ask Sam for help').count());
      await agrim.tap(agrim.button('Ask Sam for help'), 'Ask Sam for help');
      await dialog(agrim).first().waitFor({ timeout: 8000 });
      expect(await agrim.waitSeen('Sam picks who to introduce.', 5000), 'no count line');
      const chips = dialog(agrim).getByRole('button', { name: /^Someone who knows / });
      expect(await waitFor(async () => (await chips.count()) === 3, { timeout: 10000 }), `${await chips.count()} chips`);
      const names = await chips.evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
      expect(names.some((n) => /fundraising/i.test(n)), `chips ${names}`);
      await sleep(500);
      await R.shot(agrim.page, 'vouch-agrim-ask-chips');
      return names.join(' | ');
    });
    await step('F23: speaking an ask fills the field and a draft follows (speech stand-in, no microphone)', { needs: ['v-chips'], who: [agrim], key: 'v-speech' }, async () => {
      const mic = inDialog(agrim, 'Dictate');
      expect((await mic.count()) === 1, 'no Dictate button in the ask field');
      await agrim.tap(mic, 'Dictate');
      expect(await waitFor(async () => (await inDialog(agrim, 'Stop dictation').count()) === 1, { timeout: 5000 }), 'did not start listening');
      await agrim.page.evaluate(() => window.__speech.say('someone who knows fundraising for a seed round', true));
      await sleep(300);
      await agrim.tap(inDialog(agrim, 'Stop dictation'), 'Stop dictation');
      const field = dialog(agrim).getByRole('textbox', { name: 'What do you need?', exact: true });
      expect(await waitFor(async () => /fundraising for a seed round/i.test(await field.inputValue()), { timeout: 8000 }), `field "${await field.inputValue()}"`);
      const send = inDialog(agrim, 'Send to Sam');
      expect(await waitFor(async () => (await send.count()) > 0 && (await send.getAttribute('aria-disabled')) !== 'true', { timeout: 10000 }), 'no draft or Send');
      const boxes = await dialog(agrim).getByRole('textbox').count();
      const chips = await dialog(agrim).getByRole('button', { name: /^Someone who knows / }).count();
      expect(boxes === 2 && chips === 0, `${boxes} fields, ${chips} chips`);
      const starts = await agrim.page.evaluate(() => window.__speech.starts.length);
      await R.shot(agrim.page, 'vouch-agrim-ask-spoken-draft');
      await agrim.tap(send, 'Send to Sam');
      expect(await waitFor(async () => agrim.path() === '/inbox', { timeout: 10000 }), `not on Inbox: ${agrim.path()}`);
      state.r1 = (await call(env, A, 'get_inbox')).find((r) => r.role === 'requester' && r.status === 'waiting');
      expect(state.r1, 'no waiting request after Send');
      return `recognizer starts: ${starts}; ask sent: "${state.r1?.message}"`;
    });
    await step('F26: Sam picks Priya and Ravi: "Vouch for Agrim (2)", two notes, confirm', { needs: ['v-speech'], who: [sam], key: 'v-vouch' }, async () => {
      await sam.goto('/inbox?segment=requests', { ready: () => sam.seen('Agrim asks for an introduction') });
      const tp = sam.role('checkbox', 'Vouch for Priya');
      const tr = sam.role('checkbox', 'Vouch for Ravi');
      await tp.first().waitFor({ timeout: 10000 });
      await tr.first().waitFor({ timeout: 10000 });
      const card = sam.button('Vouch for Agrim');
      expect((await card.first().getAttribute('aria-disabled')) === 'true', '"Vouch for Agrim" is enabled with nobody picked');
      await sam.tap(tp, 'Vouch Priya');
      await sam.tap(tr, 'Vouch Ravi');
      expect(await waitFor(async () => (await sam.button('Vouch for Agrim (2)').count()) === 1, { timeout: 3000 }), 'no "Vouch for Agrim (2)"');
      expect((await tp.first().getAttribute('aria-checked')) === 'true' && (await tr.first().getAttribute('aria-checked')) === 'true', 'toggles not checked');
      await R.shot(sam.page, 'vouch-sam-two-picked');
      await sam.tap(sam.button('Vouch for Agrim (2)'), 'Vouch for Agrim (2)');
      expect(await sam.waitSeen('Vouch for Agrim to Priya and Ravi?', 8000), 'no confirm title');
      expect(await sam.seen('Priya and Ravi will each see your name, the ask and your note to them, but not each other. This cannot be undone.'), 'no body');
      const np = dialog(sam).getByRole('textbox', { name: 'Your note to Priya, drafted for you. Edit or clear it.', exact: true });
      const nr = dialog(sam).getByRole('textbox', { name: 'Your note to Ravi, drafted for you. Edit or clear it.', exact: true });
      expect(await waitFor(async () => (await np.inputValue()).length > 0 && (await nr.inputValue()).length > 0, { timeout: 8000 }), 'notes empty');
      await nr.fill('Ravi, Agrim is raising soon; worth a chat.');
      state.notes = { priya: await np.inputValue(), ravi: await nr.inputValue() };
      await sleep(800); // the popup's entrance
      await R.shot(sam.page, 'vouch-sam-two-notes');
      await sam.tap(inDialog(sam, 'Vouch for Agrim'), 'confirm');
      expect(await sam.waitGone('Agrim asks for an introduction', 10000), 'the card stays');
      // The card leaves at once (the answer is queued); the server has the vouch a moment later.
      let mine;
      const sent = await waitFor(async () => {
        mine = (await call(env, S, 'get_inbox')).find((r) => r.id === state.r1.id);
        return mine?.targets?.length === 2;
      }, { timeout: 10000 });
      expect(sent, `targets ${JSON.stringify(mine?.targets)}`);
    });
    await step('F26: Priya and Ravi each see only their own introduction and note', { needs: ['v-vouch'], who: [priya, ravi], key: 'v-cards' }, async () => {
      await priya.goto('/inbox?segment=requests', { ready: () => priya.seen('Sam vouches for Agrim') });
      await ravi.goto('/inbox?segment=requests', { ready: () => ravi.seen('Sam vouches for Agrim') });
      expect(await priya.seen(state.notes.priya), 'Priya\'s note missing');
      expect(await ravi.seen(state.notes.ravi), 'Ravi\'s note missing');
      const pr = await leaks(priya, 'Ravi', V.userId);
      const rp = await leaks(ravi, 'Priya', P.userId);
      expect(pr.length === 0 && rp.length === 0, `Priya sees Ravi: ${pr}; Ravi sees Priya: ${rp}`);
    });
    await step('F26: Priya accepts (chat opens), Ravi ignores (confirm)', { needs: ['v-cards'], who: [priya, ravi], key: 'v-answer' }, async () => {
      await priya.tap(priya.button('Accept'), 'Accept');
      expect(await waitFor(async () => priya.path().startsWith('/chat/'), { timeout: 15000 }), `no chat: ${priya.path()}`);
      await ravi.tap(ravi.button('Ignore'), 'Ignore');
      await dialog(ravi).first().waitFor({ timeout: 8000 });
      await ravi.tap(inDialog(ravi, 'Ignore'), 'confirm Ignore');
      expect(await ravi.waitGone('Sam vouches for Agrim', 10000), 'Ravi\'s card stays');
    });
    await step('F26: Agrim sees Accepted and one group chat, and nothing of Ravi anywhere', { needs: ['v-answer'], who: [agrim] }, async () => {
      await freshLoad(agrim, '/inbox?segment=requests', () => agrim.seen('Your requests'));
      const rows = await waitFor(async () => {
        const r = await myRows(agrim);
        return r.length === 1 && /Accepted/.test(r[0].text) ? r : null;
      }, { timeout: 15000 });
      expect(rows, `rows ${JSON.stringify(await myRows(agrim))}`);
      await R.shot(agrim.page, 'vouch-agrim-accepted');
      const chats = await call(env, A, 'get_chats');
      const groups = chats.filter((c) => c.kind === 'group' || c.type === 'group' || (c.members?.length ?? 0) > 1);
      await agrim.goto('/inbox?segment=chats', { ready: () => agrim.page.getByRole('tablist', { name: 'Inbox', exact: true }).count() });
      await sleep(2500);
      await R.shot(agrim.page, 'vouch-agrim-chats');
      const found = await leaks(agrim, 'Ravi', V.userId);
      expect(found.length === 0, found.join(' | '));
      expect(chats.length === 1, `get_chats: ${chats.length} chats (${JSON.stringify(groups).slice(0, 200)})`);
      return `received ${agrim.received.length} responses and frames; no "Ravi" and no Ravi id`;
    });
    await step('F26: Sam\'s Past row: "You vouched for Agrim" over "Priya: Accepted. Ravi: Closed."', { needs: ['v-answer'], who: [sam] }, async () => {
      await freshLoad(sam, '/inbox/past-requests', () => sam.seen('Past requests'));
      expect(await sam.waitSeen('You vouched for Agrim', 15000), 'no row title');
      expect(await sam.waitSeen('Priya: Accepted. Ravi: Closed.', 5000), 'no status line');
      await R.shot(sam.page, 'vouch-sam-past');
    });
    await step('F25: the server refuses to cancel the accepted request; its row opens the chat, not a popup', { needs: ['v-answer'], who: [agrim] }, async () => {
      const code = await refusal(env, A, 'cancel_intro_request', { p_request: state.r1.id });
      expect(code === 'not_allowed', `cancel: ${code}`);
      const inbox = await call(env, A, 'get_inbox');
      const conv = inbox.find((r) => r.id === state.r1.id)?.conversation_id;
      await agrim.goto('/inbox?segment=requests', { ready: () => agrim.seen('Your requests') });
      await agrim.tap(agrim.page.getByRole('button', { name: /^You asked Sam\./ }), 'row');
      expect(await waitFor(async () => agrim.path() === `/chat/${conv}`, { timeout: 10000 }), `at ${agrim.path()}, want /chat/${conv}`);
    });
    const extra = {};
    await step('F26: three more people meet Sam; a 4th pick shows "Pick up to 3" and is not picked', { needs: ['v-answer'], who: [sam], key: 'v-four' }, async () => {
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
      await freshLoad(sam, '/inbox?segment=requests', () => sam.seen('Agrim asks for an introduction'));
      for (const n of ['Ravi', 'Mina', 'Theo', 'Jun']) await sam.role('checkbox', `Vouch for ${n}`).first().waitFor({ timeout: 10000 });
      for (const n of ['Ravi', 'Mina', 'Theo']) await sam.tap(sam.role('checkbox', `Vouch for ${n}`), `Vouch ${n}`);
      await sam.tap(sam.role('checkbox', 'Vouch for Jun'), 'Vouch Jun');
      expect(await sam.waitSeen('Pick up to 3', 3000), 'no "Pick up to 3"');
      await sleep(500);
      await R.shot(sam.page, 'vouch-sam-pick-up-to-3');
      expect((await sam.role('checkbox', 'Vouch for Jun').first().getAttribute('aria-checked')) === 'false', 'Jun is picked');
      expect((await sam.button('Vouch for Agrim (3)').count()) === 1, 'no "Vouch for Agrim (3)"');
      await sam.tap(sam.role('checkbox', 'Vouch for Ravi'), 'unpick Ravi');
      expect(await waitFor(async () => (await sam.button('Vouch for Agrim (2)').count()) === 1, { timeout: 3000 }), 'no "Vouch for Agrim (2)" after unpicking');
      await sam.tap(sam.button('Vouch for Agrim (2)'), 'Vouch for Agrim (2)');
      expect(await sam.waitSeen('Vouch for Agrim to Mina and Theo?', 8000), 'no confirm for Mina and Theo');
      await sam.tap(inDialog(sam, 'Vouch for Agrim'), 'confirm');
      expect(await sam.waitGone('Agrim asks for an introduction', 10000), 'the card stays');
    });
    await step('F26: both accept: Agrim has two separate new group chats, neither target sees the other, the row opens the newest', { needs: ['v-four'], who: [agrim] }, async () => {
      // The card goes as soon as Sam confirms; the vouch itself is a queued action still in flight.
      const reached = () => Promise.all([extra.mina, extra.theo].map(async (t) => (await call(env, t, 'get_inbox')).some((r) => r.id === state.r2)));
      expect(await waitFor(async () => (await reached()).every(Boolean), { timeout: 15000 }), 'the vouch did not reach Mina and Theo');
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
      await freshLoad(agrim, '/inbox?segment=requests', () => agrim.seen('Your requests'));
      const row = agrim.page.getByRole('button', { name: /^You asked Sam\. An angel investor\?/ });
      await row.first().waitFor({ timeout: 10000 });
      expect(/Accepted/.test(await row.first().innerText()), 'the row is not Accepted');
      await agrim.tap(row, 'row');
      expect(await waitFor(async () => agrim.path() === `/chat/${b.conversation_id}`, { timeout: 10000 }), `at ${agrim.path()}, want Theo's chat /chat/${b.conversation_id}`);
      await R.shot(agrim.page, 'vouch-agrim-newest-chat');
      await agrim.goto('/inbox?segment=chats', { ready: () => agrim.page.getByRole('tablist', { name: 'Inbox', exact: true }).count() });
      await sleep(2500);
      await R.shot(agrim.page, 'vouch-agrim-three-chats');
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
    const engines = { chromium: browser, webkit: await webkit.launch() };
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
     * Request rows, from their titles (brief 10): the title's lines, the subtitle's lines,
     * whether `want` shows whole in the subtitle (not under its clamp or the ellipsis), and
     * whether the time and status overlap the text.
     */
    const rowsLayout = (titles, want) =>
      titles.evaluateAll(
        (els, want) =>
          els.map((title) => {
            let row = title.parentElement;
            while (row && !(getComputedStyle(row).flexDirection === 'row' && ['72px', '64px'].includes(getComputedStyle(row).minHeight))) row = row.parentElement;
            const sub = title.nextElementSibling;
            const lh = (e) => parseFloat(getComputedStyle(e).lineHeight);
            const lines = (e) => Math.round(e.getBoundingClientRect().height / lh(e));
            let whole = null;
            const at = sub ? sub.textContent.indexOf(want) : -1;
            if (at >= 0 && sub.firstChild) {
              const box = sub.getBoundingClientRect();
              const clamped = sub.scrollHeight > sub.clientHeight + 1;
              const range = document.createRange();
              whole = true;
              for (let i = at; i < at + want.length; i += 1) {
                range.setStart(sub.firstChild, i);
                range.setEnd(sub.firstChild, i + 1);
                const r = range.getClientRects()[0];
                if (!r) continue;
                if (r.bottom > box.bottom + 0.5 || r.right > box.right + 0.5) whole = false;
                // The clamp's last line ends in the ellipsis: the wanted words must end before it.
                if (clamped && r.bottom > box.bottom - lh(sub) + 0.5 && r.right > box.right - 14) whole = false;
              }
            }
            const text = title.parentElement.getBoundingClientRect();
            const end = row?.lastElementChild?.getBoundingClientRect();
            const overlap = end ? end.left < text.right - 0.5 && end.top < text.bottom - 0.5 && end.bottom > text.top + 0.5 : null;
            return { title: title.textContent, titleLines: lines(title), sub: sub?.textContent ?? null, subLines: sub ? lines(sub) : 0, whole, overlap };
          }),
        want,
      );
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
          await step(`layout ${where}: Asked pill, request popup and its confirm`, { who: [agrim] }, async () => {
            expect(await searchFundraising(agrim, () => agrim.button('Asked Sam').count()), 'no "Asked Sam"');
            const fit = await fits(agrim.button('Asked Sam'));
            await R.shot(agrim.page, shotName('search-asked'));
            expect(fit.ok, `pill ${JSON.stringify(fit)}`);
            await agrim.tap(agrim.button('Asked Sam'), 'Asked');
            await dialog(agrim).first().waitFor({ timeout: 8000 });
            await sleep(600);
            const requestChain = await chainFit(agrim.page);
            await R.shot(agrim.page, shotName('request-popup'));
            await agrim.tap(inDialog(agrim, 'Cancel request'), 'Cancel request');
            await agrim.waitSeen('Cancel this request?', 5000);
            await sleep(400);
            await R.shot(agrim.page, shotName('request-confirm'));
            await agrim.tap(inDialog(agrim, 'Keep it'), 'Keep it');
            expect(await agrim.waitSeen('You asked Sam', 5000), 'Keep it did not go back');
            await agrim.tap(inDialog(agrim, 'Close'), 'Close');
            expect(requestChain.ok, `request popup chain ${JSON.stringify(requestChain)}`);
          });
          await step(`layout ${where}: "Ask again at 12:40" fits in search and on the profile`, { who: [agrim] }, async () => {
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
          await step(`layout ${where}: the profile Ask popup with its chips, then its draft`, { who: [agrim] }, async () => {
            await fakeStatus(agrim, {});
            await freshLoad(agrim, `/person/${S.userId}`, () => agrim.button('Ask Sam for help').count());
            await agrim.tap(agrim.button('Ask Sam for help'), 'Ask Sam for help');
            const chips = dialog(agrim).getByRole('button', { name: /^Someone who knows / });
            expect(await waitFor(async () => (await chips.count()) === 3, { timeout: 10000 }), `${await chips.count()} chips`);
            await sleep(500);
            const card = await dialog(agrim).first().evaluate((el) => el.getBoundingClientRect().right);
            const rights = await chips.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().right));
            const askChain = await chainFit(agrim.page);
            await R.shot(agrim.page, shotName('ask-chips'));
            await agrim.tap(chips.first(), 'chip');
            await waitFor(async () => (await inDialog(agrim, 'Send to Sam').count()) > 0, { timeout: 10000 });
            await sleep(500);
            await R.shot(agrim.page, shotName('ask-draft'));
            await agrim.page.keyboard.press('Escape');
            expect(rights.every((r) => r <= card + 0.5 && r <= w), `chip right edges ${rights}, card ${card}, window ${w}`);
            // Brief 10: the × never sits on the chain's "?".
            expect(askChain.ok && askChain.gap !== null && askChain.gap >= 0, `Ask popup chain ${JSON.stringify(askChain)}`);
            await agrim.page.unroute(STATUS_ROUTE).catch(() => {});
          });
          await step(`layout ${where}: Inbox rows with the time over the pill`, { who: [agrim] }, async () => {
            await agrim.goto('/inbox?segment=requests', { ready: () => agrim.seen('Your requests') });
            await waitFor(async () => (await myRows(agrim)).length === 2, { timeout: 10000 });
            const fit = await fits(agrim.page.getByRole('button', { name: /^You asked Sam\./ }).filter({ visible: true }));
            const mine = await rowsLayout(agrim.page.getByText('You asked Sam', { exact: true }).filter({ visible: true }), 'Someone who knows fundraising');
            await R.shot(agrim.page, shotName('inbox-rows'));
            expect(fit.right <= w + 0.5, `row ${JSON.stringify(fit)}`);
            // The preview starts with the ask, not the draft's "Could you introduce me to".
            const asks = await agrim.page.getByRole('button', { name: /^You asked Sam\. Someone who / }).filter({ visible: true }).count();
            expect(asks === 2, `${asks} of 2 rows start their preview with the ask`);
            // Brief 10 (F25 at 320): one line of title, the handoff's example whole, nothing on the text.
            expect(mine.length === 2 && mine.every((r) => r.titleLines === 1 && r.overlap === false), `rows ${JSON.stringify(mine)}`);
            expect(mine.some((r) => r.whole === true), `"Someone who knows fundraising" not whole: ${JSON.stringify(mine)}`);
          });
          await step(`layout ${where}: Sam's card with two picked, the two-note confirm, the Past row`, { who: [sam] }, async () => {
            await sam.goto('/inbox?segment=requests', { ready: () => sam.seen('Agrim asks for an introduction') });
            const boxes = sam.page.getByRole('checkbox', { name: /^Vouch for / }).filter({ visible: true });
            await boxes.first().waitFor({ timeout: 10000 });
            const n = await boxes.count();
            const widths = async () => Promise.all([0, 1].slice(0, n).map(async (i) => Math.round((await boxes.nth(i).boundingBox())?.width ?? 0)));
            const before = await widths();
            for (let i = 0; i < Math.min(2, n); i++) await sam.tap(boxes.nth(i), 'Vouch toggle');
            await sleep(400);
            const fit = await fits(boxes);
            const after = await widths();
            const broken = await brokenWords(sam.page);
            await R.shot(sam.page, shotName('card-picked'));
            if (n >= 2) {
              await sam.tap(sam.button('Vouch for Agrim (2)'), 'Vouch for Agrim (2)');
              await dialog(sam).first().waitFor({ timeout: 8000 });
              await sleep(800);
              await R.shot(sam.page, shotName('vouch-confirm'));
              await sam.tap(inDialog(sam, 'Not yet'), 'Not yet');
            }
            await sam.goto('/inbox/past-requests', { ready: () => sam.seen('Past requests') });
            expect(await sam.waitSeen('You vouched for Agrim', 10000), 'no Past row');
            expect(await sam.seen('Priya: Waiting. Ravi: Closed.'), 'no status line');
            const past = await rowsLayout(sam.page.getByText('You vouched for Agrim', { exact: true }).filter({ visible: true }), 'Priya: Waiting. Ravi: Closed.');
            await R.shot(sam.page, shotName('past-row'));
            // One line under 375 (the time and status go under the text); frame 46 draws "You vouched for / Leo" on two at 390.
            const titleMax = w < 375 ? 1 : 2;
            expect(past.length === 1 && past[0].titleLines <= titleMax && past[0].whole === true && past[0].overlap === false, `Past row ${JSON.stringify(past)}`);
            expect(n >= 2 && fit.ok, `${n} candidates; toggle ${JSON.stringify(fit)}`);
            // A pick never moves the row's text, and no word of a tag line breaks inside itself.
            expect(JSON.stringify(before) === JSON.stringify(after), `toggle widths off ${before}, on ${after}`);
            expect(broken.length === 0, `words broken inside: ${broken.join(' / ')}`);
          });
          await agrim.close();
          await sam.close();
        }
      }
    }
    await engines.webkit.close();
  }
} catch (e) {
  R.record('run', false, e?.stack ?? String(e));
} finally {
  await browser.close().catch(() => {});
  const ok = R.finish();
  process.exit(ok ? 0 : 1);
}
