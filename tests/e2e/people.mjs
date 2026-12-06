// People, safety and chat on the web (fixes F4, F6, F7, F14, F19, F20, and brief 03 D15), in
// real browsers.
//
//   node tests/e2e/people.mjs [--base=http://localhost:8081] [--out=<dir>] [--only=flow|look]
//        [--engines=chromium,webkit]
//
// flow: once per engine (Chromium 375x667 light, WebKit 390x844 dark). Each seeds its own world
//   (r07c, r07w: --demo=accepted, so Agrim met Sam, Dev, Noor and Kai, Sam met Priya, Dev met
//   Jun and Lena, Sam introduced Agrim to Priya, and Agrim has direct chats with Sam and Dev)
//   and checks, signed in as the person each check names:
//   F4   Your profile: every foot row's label at one x (the icon column); the email mark; no
//        Blocked row at 0; Delete account and its icon in the error colour; the confirm's
//        words. Then a new account (made through the API, with one connection) deletes itself
//        in the app: it lands on Sign in, cannot sign in again, and its profiles,
//        connections and auth.users rows are gone.
//   F19  Sam's profile: "Sam can introduce you" / "Say what you need. Sam picks the right
//        person." on an outlined card (inset 1px ring, no border; UI-A), and "Ask Sam for help". The seed's
//        accepted ask to Sam is dated "11:41", so from 12:46 to 23:41 Sam's button is F24's
//        disabled "Ask again at" pill: the check follows get_ask_status(). Dev's profile
//        (never asked) shows "Ask Dev for help" at any hour.
//   F14  The direct header opens Sam's profile; the direct menu in the handoff's order;
//        Mute, then Unmute; View profile; the group header and the group menu's View profile
//        open "People in this chat" (Priya introduced by Sam first, then Sam); Priya's row opens
//        her Introduced contact screen without her sentence; Sam's sender line opens his
//        profile. Delete chat: its confirm, Inbox on Chats without the chat, Sam keeps every
//        message, Sam's new message brings the chat back with only that message, and Message
//        on Sam's profile opens the same chat. Block from a chat: Inbox on Chats, the chat gone.
//   F6   Report from a profile without "Also block": "Report sent", Done stays on the profile.
//        With "Also block" (from All people): "You've also blocked Kai.", Done goes back to
//        All people, Kai gone. From a chat: Report sent, Done stays in the chat. Enter on the
//        sent state presses Done. A reports row each time, no notification for the reported.
//   F7   Blocked row "Blocked, 1" opens /profile/blocked: the caption, Kai with "Unblock Kai";
//        Unblock (no confirm) shows the toast, then "Nobody blocked."; the row is gone after.
//   F20  The profile menu's order; Remove popup (two radios, the first checked, keyboard
//        Space selects); one way: the toast "Removed Noor.", back to All people without
//        Noor, Noor still sees Agrim with no intro card and no Ask, and can message him; no
//        notification. Both ways from a direct chat: the toast, Inbox on Chats, the chat
//        still listed and read only for both.
//   D15  Dev blocks Jun and removes Lena both ways while each has their chat with Dev open
//        (composer showing): each sends; no "Not sent", nothing stored, the composer gives way
//        to "You're not connected. ..."; after a reload Jun's and Lena's screens have the same
//        words and the same buttons, and neither has a composer. The offline queue: Priya
//        sends offline in her open chat with Sam, Sam blocks her, she comes back online; Noor
//        sends offline and closes the app, Agrim removes her both ways, the app starts again.
//        Both times: no "Not sent", nothing stored, the line, and (Noor) an empty queue.
// look: per engine at 320x568, 375x667 and 390x844, light and dark, one world (r07l): Your
//   profile's foot (Blocked row), Blocked, a profile, its menu, Remove, Report sent, the direct
//   chat menu, Delete chat, People in this chat, and a read-only direct chat. Each is
//   screenshotted; nothing may overflow sideways; every popup button can be scrolled into the
//   window; the foot labels share one x. Brief 10 (F14 at 320): the chat headers' words are
//   never cut: "Mia" over "Met in person, just now" (a person Agrim met just now, empty
//   chat) and "Priya and Sam" over "Intro by Sam, 3 people". Brief 11 (F21 at 320): a search
//   for "fundraising" shows Priya under "Already connected" with "Introduced by Sam" whole
//   (two lines at 320, one at 375 and 390) and clear of her Message pill.
//
// Prints PASS or FAIL per check, saves screenshots into --out, exits 1 if a check failed.
// Needs: the app at --base (`npm run web`), the local Supabase stack, Chromium and WebKit for
// tests/e2e. No camera (no step scans). Haptics do not exist on the web: see the iPhone list
// in the brief.
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium, webkit } from 'playwright';

import { localDbUrl, parseArgs, readEnv, repoRoot } from './lib/env.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const stamp = Date.now().toString(36);
const out = path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-people-${stamp}`)));
const only = args.only ? String(args.only) : null;
const engines = String(args.engines ?? 'chromium,webkit').split(',');
const env = readEnv();
const PASSWORD = 'meshfolk-dev';
const NOT_CONNECTED = "You're not connected. Scan each other's code in person to connect again.";
const NOT_SENT = 'Not sent. Tap to try again.';
mkdirSync(out, { recursive: true });

const pg = createRequire(path.join(repoRoot, 'tests/backend/package.json'))('pg');
const dbUrl = localDbUrl();
if (!dbUrl) throw new Error('no database URL from `supabase status`');

let failed = 0;
function check(where, name, ok, detail = '') {
  if (!ok) failed += 1;
  console.log(`${where.padEnd(26)} ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  return ok;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, timeout = 15000, step = 200) {
  const end = Date.now() + timeout;
  let last;
  while (Date.now() < end) {
    try {
      last = await fn();
      if (last) return last;
    } catch {
      // not there yet
    }
    await sleep(step);
  }
  return last ?? false;
}

// ── The stack, without the app ──────────────────────────────────────────────────────────

function seed(world, mode) {
  execSync(`npm --prefix tests/backend run seed -- --world=${world} ${mode}`, { cwd: repoRoot, stdio: 'pipe' });
}

async function auth(email) {
  const res = await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: env.anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  const body = await res.json();
  return res.ok ? { ok: true, id: body.user.id, token: body.access_token, email } : { ok: false, status: res.status };
}

async function call(token, method, route, body) {
  const res = await fetch(`${env.supabaseUrl}${route}`, {
    method,
    headers: {
      apikey: env.anonKey,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let parsed = text;
  try {
    parsed = JSON.parse(text);
  } catch {
    // plain text
  }
  return { ok: res.ok, status: res.status, body: parsed };
}
const rpc = (who, fn, a = {}) => call(who.token, 'POST', `/rest/v1/rpc/${fn}`, a);
const messagesOf = (who, conversation) =>
  call(who.token, 'GET', `/rest/v1/messages?conversation_id=eq.${conversation}&select=id,body&order=id`);
const send = (who, conversation, body) => call(who.token, 'POST', '/rest/v1/messages', { conversation_id: conversation, body });

async function sql(text, params = []) {
  const client = new pg.Client({ connectionString: dbUrl });
  await client.connect();
  try {
    return (await client.query(text, params)).rows;
  } finally {
    await client.end();
  }
}
const notificationsFor = async (id) => Number((await sql('select count(*) from public.notifications where user_id = $1', [id]))[0].count);
const reportsOf = async (by, about) =>
  Number((await sql('select count(*) from public.reports where reporter_id = $1 and reported_id = $2', [by, about]))[0].count);

// ── One signed-in person in one browser context ─────────────────────────────────────────

async function open(browser, email, viewport, scheme) {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const root = () => page.waitForFunction(() => document.querySelector('#root')?.childElementCount > 0, null, { timeout: 180000 });
  await page.goto(`${base}/email`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await root();
  await page.getByLabel('Email', { exact: true }).fill(email);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.keyboard.press('Enter');
  await page.waitForURL((u) => !['/email', '/sign-in', '/'].includes(u.pathname), { timeout: 60000 });
  await sleep(1500);
  const p = {
    page,
    ctx,
    errors,
    path: () => new URL(page.url()).pathname,
    at: () => {
      const u = new URL(page.url());
      return `${u.pathname}${u.search}`;
    },
    async go(route, ready) {
      await page.goto(`${base}${route}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
      await root();
      if (ready) await until(ready, 30000);
      await sleep(600);
    },
    seen: async (t) => (await page.getByText(t, { exact: true }).filter({ visible: true }).count()) > 0,
    waitSeen: (t, ms = 10000) => until(() => p.seen(t), ms),
    waitGone: (t, ms = 10000) => until(async () => !(await p.seen(t)), ms),
    button: (name) =>
      page.getByRole('button', typeof name === 'string' ? { name, exact: true } : { name }).filter({ visible: true }),
    dialog: (text) => {
      const d = page.getByRole('dialog').filter({ visible: true });
      return text ? d.filter({ hasText: text }) : d;
    },
    dialogs: () => page.getByRole('dialog').filter({ visible: true }).count(),
    async dialogButtons() {
      return page.evaluate(() => {
        const d = [...document.querySelectorAll('[role="dialog"]')].pop();
        return d ? [...d.querySelectorAll('[role="button"],button')].map((b) => b.getAttribute('aria-label') || b.innerText.trim()) : [];
      });
    },
    body: async () => (await page.evaluate(() => document.body.innerText)).replace(/\s+/g, ' ').trim(),
    composer: () => page.getByRole('textbox', { name: 'Message', exact: true }).filter({ visible: true }).count(),
    // After a popup's 240ms entrance.
    shot: async (name) => {
      await sleep(450);
      await page.screenshot({ path: path.join(out, `${name}.png`) });
    },
    async tapIn(dialogText, name) {
      await p.dialog(dialogText).getByRole('button', typeof name === 'string' ? { name, exact: true } : { name }).first().click();
    },
    close: () => ctx.close(),
  };
  return p;
}

/** Inbox shows Chats (the screen drops ?segment=chats from the address once it has used it). */
async function onChats(p) {
  if (p.path() !== '/inbox') return false;
  const tab = p.page.getByRole('tab', { name: /^Chats/ }).filter({ visible: true }).first();
  return (await tab.getAttribute('aria-selected')) === 'true';
}

/** Type into the composer and press Send. */
async function typeAndSend(p, text) {
  const box = p.page.getByRole('textbox', { name: 'Message', exact: true }).first();
  await box.click();
  await box.fill(text);
  await p.button('Send').first().click();
}

/** Label x of each text (the icon column puts them all at one x). */
function labelXs(p, texts) {
  return p.page.evaluate((list) => {
    const xs = {};
    for (const t of list) {
      const el = [...document.querySelectorAll('div,span')].find((e) => e.childElementCount === 0 && e.textContent === t);
      xs[t] = el ? Math.round(el.getBoundingClientRect().x * 10) / 10 : null;
    }
    return xs;
  }, texts);
}

/** The colour of a row's label and of the icon in the same row, both as rgb(). */
function rowColours(p, label) {
  return p.page.evaluate((text) => {
    const toRgb = (c) => {
      const probe = document.createElement('span');
      probe.style.color = c;
      document.body.appendChild(probe);
      const v = getComputedStyle(probe).color;
      probe.remove();
      return v;
    };
    const el = [...document.querySelectorAll('div,span')].find((e) => e.childElementCount === 0 && e.textContent === text);
    if (!el) return null;
    let row = el;
    while (row && !row.querySelector('svg')) row = row.parentElement;
    const svg = row?.querySelector('svg');
    const stroke = svg ? svg.getAttribute('stroke') || svg.querySelector('[stroke]')?.getAttribute('stroke') || getComputedStyle(svg).color : null;
    return { label: getComputedStyle(el).color, icon: stroke ? toRgb(stroke) : null };
  }, label);
}

/** The first ancestor of a text that paints a background: border, ring and fill. */
function cardOf(p, text) {
  return p.page.evaluate((t) => {
    const el = [...document.querySelectorAll('div,span')].find((e) => e.childElementCount === 0 && e.textContent === t);
    let n = el;
    while (n && getComputedStyle(n).backgroundColor === 'rgba(0, 0, 0, 0)') n = n.parentElement;
    if (!n) return null;
    const s = getComputedStyle(n);
    return { boxShadow: s.boxShadow, border: `${s.borderTopWidth} ${s.borderRightWidth} ${s.borderBottomWidth} ${s.borderLeftWidth}`, fill: s.backgroundColor };
  }, text);
}

/** The chat header's words (brief 10): each text, and whether it is cut. */
function headerTexts(p) {
  return p.page.evaluate(async () => {
    await document.fonts.ready;
    const visible = (sel) => [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length > 0);
    const back = visible('[aria-label="Back"]');
    const more = visible('[aria-label="More"]');
    if (!back || !more) return null;
    let row = back.parentElement;
    while (row && !row.contains(more)) row = row.parentElement;
    return [...row.querySelectorAll('div')]
      .filter((d) => d.children.length === 0 && d.textContent.trim())
      .map((d) => ({ text: d.textContent, cut: d.scrollWidth > d.clientWidth + 1 }));
  });
}
/** The visible text `text` (one RN Text): its lines, and whether a character is cut off or clamped. */
function wholeText(p, text) {
  return p.page.evaluate(async (text) => {
    await document.fonts.ready;
    const el = [...document.querySelectorAll('div')].find((d) => d.children.length === 0 && d.textContent === text && d.getClientRects().length > 0);
    if (!el) return null;
    const box = el.getBoundingClientRect();
    let cut = el.scrollHeight > el.clientHeight + 1 || el.scrollWidth > el.clientWidth + 1;
    const range = document.createRange();
    for (let i = 0; i < text.length; i += 1) {
      range.setStart(el.firstChild, i);
      range.setEnd(el.firstChild, i + 1);
      const r = range.getClientRects()[0];
      if (r && (r.bottom > box.bottom + 0.5 || r.right > box.right + 0.5)) cut = true;
    }
    return { cut, lines: Math.round(box.height / parseFloat(getComputedStyle(el).lineHeight)), right: Math.round(box.right * 10) / 10 };
  }, text);
}
const wholeHeader = (texts, want) => Array.isArray(texts) && texts.map((t) => t.text).join(' | ') === want.join(' | ') && texts.every((t) => !t.cut);

/** Nothing on the page is wider than the window. */
function sideways(p) {
  return p.page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const wide = [...document.querySelectorAll('[role="button"],[role="dialog"],[role="radio"]')]
      .filter((e) => e.getClientRects().length > 0)
      .map((e) => e.getBoundingClientRect())
      .filter((r) => r.right > w + 1 || r.left < -1);
    return { overflow: document.documentElement.scrollWidth > w + 1, wide: wide.length };
  });
}

/** Every button in the open popup can be scrolled fully into the window. */
async function popupReachable(p) {
  const buttons = p.page.getByRole('dialog').last().getByRole('button');
  const n = await buttons.count();
  const missed = [];
  const vp = p.page.viewportSize();
  for (let i = 0; i < n; i += 1) {
    const b = buttons.nth(i);
    await b.scrollIntoViewIfNeeded().catch(() => {});
    const box = await b.boundingBox();
    if (!box || box.y < -1 || box.y + box.height > vp.height + 1 || box.x < -1 || box.x + box.width > vp.width + 1) {
      missed.push((await b.getAttribute('aria-label')) ?? (await b.innerText()));
    }
  }
  return missed;
}

// ── flow ──────────────────────────────────────────────────────────────────────────────

async function flow(engine, viewport, scheme) {
  const where = `${engine} ${viewport.width}x${viewport.height} ${scheme}`;
  const ok = (name, cond, detail) => check(where, name, cond, detail);
  const world = `r07${engine[0]}`;
  const shot = (p, name) => p.shot(`flow-${engine}-${name}`);
  seed(world, '--demo=accepted');
  const acc = {};
  for (const k of ['agrim', 'sam', 'priya', 'dev', 'noor', 'kai', 'jun', 'lena']) acc[k] = await auth(`${world}.${k}@meshfolk.test`);
  const group = (await rpc(acc.agrim, 'get_chats')).body.find((c) => c.kind === 'intro').id;
  const withSam = (await rpc(acc.agrim, 'open_direct_chat', { p_contact: acc.sam.id })).body;
  const withDev = (await rpc(acc.agrim, 'open_direct_chat', { p_contact: acc.dev.id })).body;
  const priyaBio = (await rpc(acc.priya, 'get_my_profile')).body?.bio ?? null;

  const browser = await (engine === 'webkit' ? webkit : chromium).launch();
  const people = [];
  const as = async (k) => {
    const p = await open(browser, acc[k].email, viewport, scheme);
    people.push(p);
    return p;
  };
  try {
    const A = await as('agrim');

    // F4: Your profile's foot.
    await A.go('/profile', () => A.seen('Delete account'));
    await A.page.getByText('Delete account', { exact: true }).scrollIntoViewIfNeeded();
    // UI-A: Appearance moved out of the foot (a section title under the tags), so it is not in this column.
    const xs = await labelXs(A, ['Signed in with email', 'Sign out', 'Delete account']);
    const vals = Object.values(xs).filter((x) => x !== null);
    ok('F4: the foot labels share one x (one icon column)', vals.length === 3 && Math.max(...vals) - Math.min(...vals) <= 1, JSON.stringify(xs));
    const mail = await A.page.evaluate(() => {
      const el = [...document.querySelectorAll('div,span')].find((e) => e.childElementCount === 0 && e.textContent === 'Signed in with email');
      let row = el;
      for (let i = 0; i < 4 && row && !row.querySelector('svg'); i += 1) row = row.parentElement;
      return Boolean(row?.querySelector('svg'));
    });
    ok('F4: the email sign-in row has its mark in the icon column', mail);
    ok('F4: no Blocked row while nobody is blocked', !(await A.seen('Blocked')));
    const del = await rowColours(A, 'Delete account');
    const out_ = await rowColours(A, 'Sign out');
    ok('F4: Delete account label and icon share a colour that is not Sign out\'s', del && del.label === del.icon && del.label !== out_.label, JSON.stringify({ del, signOut: out_ }));
    await shot(A, 'f4-profile-foot');
    await A.button('Delete account').click();
    ok('F4: the confirm asks "Delete your account?"', await A.waitSeen('Delete your account?', 5000));
    ok('F4: the confirm\'s body is the handoff\'s', await A.seen("Your profile, connections and chats are removed. This can't be undone."));
    const delButtons = await A.dialogButtons();
    ok('F4: the confirm has "Delete account" and "Cancel"', delButtons.includes('Delete account') && delButtons.includes('Cancel'), delButtons.join(' | '));
    await shot(A, 'f4-delete-confirm');
    await A.tapIn('Delete your account?', 'Cancel');
    await until(async () => (await A.dialogs()) === 0, 5000);

    // F19: Sam's profile.
    await A.go(`/person/${acc.sam.id}`, () => A.seen('Sam can introduce you'));
    ok('F19: the card\'s second line names Sam once', await A.seen('Say what you need. Sam picks the right person.'));
    const card = await cardOf(A, 'Sam can introduce you');
    ok('F19: the card is outlined (UI-A: an inset 1px ring, no border)', card && /inset/.test(card.boxShadow) && /\b1px\b/.test(card.boxShadow) && card.border === '0px 0px 0px 0px', JSON.stringify(card));
    // Sam's button. The seed dates Agrim's accepted ask to Sam 60 minutes before "the last 12:41"
    // (seed-dev.ts, at(-60)), so from 12:46 to 23:41 that ask is under 12 hours old and the button
    // is F24's cooldown pill. The server's ask status says which of the two is right at this hour.
    const samAsk = ((await rpc(acc.agrim, 'get_ask_status')).body?.mutuals ?? []).find((m) => m.mutual_id === acc.sam.id);
    const cooling = Boolean(samAsk?.cooldown_until) && Date.parse(samAsk.cooldown_until) > Date.now();
    if (cooling) {
      const pill = A.button(/^Ask Sam again at /);
      const off = (await pill.count()) === 1
        && (await pill.first().evaluate((el) => el.getAttribute('aria-disabled') === 'true' || el.disabled === true));
      ok('F19/F24: Sam\'s button is the disabled "Ask again at" pill (Agrim asked Sam under 12 hours ago)',
        off && (await A.button('Ask Sam for help').count()) === 0, JSON.stringify(samAsk));
    } else {
      ok('F19: "Ask Sam for help" shows while Sam can introduce', (await A.button('Ask Sam for help').count()) === 1);
    }
    await shot(A, 'f19-person-sam');
    // Dev can introduce Agrim too (Jun, Lena) and Agrim never asked Dev: the plain button at any hour.
    await A.go(`/person/${acc.dev.id}`, () => A.seen('Dev can introduce you'));
    ok('F19: "Ask Dev for help" shows while Dev can introduce', (await A.button('Ask Dev for help').count()) === 1);
    await shot(A, 'f19-person-dev');

    // F14: the direct chat's header and menu.
    await A.go(`/chat/${withSam}`, () => A.seen('Sure. Send it over.'));
    await A.button('Sam').first().click();
    ok('F14: the direct header opens Sam\'s profile', await until(() => A.path() === `/person/${acc.sam.id}`, 8000), A.at());
    await A.go(`/chat/${withSam}`, () => A.seen('Sure. Send it over.'));
    await A.button('More').first().click();
    await A.waitSeen("View Sam's profile", 5000);
    const menu = (await A.dialogButtons()).filter((l) => l !== 'Close');
    const order = ["View Sam's profile", 'Mute', 'Remove from network', 'Report Sam', 'Block Sam', 'Delete chat', 'Cancel'];
    ok('F14: the direct menu in the handoff\'s order', order.every((o, i) => menu[i]?.startsWith(o)), menu.join(' | '));
    await shot(A, 'f14-direct-menu');
    await A.tapIn("View Sam's profile", /^Mute/);
    await until(async () => (await A.dialogs()) === 0, 5000);
    await A.button('More').first().click();
    ok('F14: after Mute the menu offers Unmute', await A.waitSeen('Unmute', 5000));
    await A.tapIn("View Sam's profile", /^Unmute/);
    await until(async () => (await A.dialogs()) === 0, 5000);
    await A.button('More').first().click();
    await A.tapIn("View Sam's profile", "View Sam's profile");
    ok('F14: View Sam\'s profile opens it', await until(() => A.path() === `/person/${acc.sam.id}`, 8000), A.at());

    // F14: the group chat's header, menu and sender lines.
    await A.go(`/chat/${group}`, () => A.seen('Intro by Sam, 3 people'));
    await A.button(/^Priya and Sam/).first().click();
    ok('F14: the group header opens "People in this chat"', await A.waitSeen('People in this chat', 5000));
    const rows = (await A.dialogButtons()).filter((l) => l !== 'Close');
    ok('F14: People rows: Priya introduced by Sam, then Sam met', rows.join(' | ') === 'Priya. Introduced by Sam | Sam. Met in person', rows.join(' | '));
    await shot(A, 'f14-people');
    await A.tapIn('People in this chat', 'Priya. Introduced by Sam');
    ok('F14: Priya\'s row opens her Introduced contact screen', await until(() => A.path() === `/intro/${acc.priya.id}`, 8000), A.at());
    ok('F14: the Introduced contact screen shows "Not connected yet"', await A.waitSeen('Not connected yet', 8000));
    ok('F14: and not her sentence', !priyaBio || !(await A.body()).includes(priyaBio), priyaBio ?? 'no sentence');
    await A.go(`/chat/${group}`, () => A.seen('Intro by Sam, 3 people'));
    await A.button('More').first().click();
    await A.waitSeen('Group chat', 5000);
    await A.tapIn('Group chat', /^View .+ profile$/);
    ok('F14: the group menu\'s View profile opens "People in this chat"', await A.waitSeen('People in this chat', 8000));
    await A.page.keyboard.press('Escape');
    await until(async () => (await A.dialogs()) === 0, 5000);
    await A.button("View Sam's profile").first().click();
    ok('F14: Sam\'s sender line opens his profile', await until(() => A.path() === `/person/${acc.sam.id}`, 8000), A.at());

    // F14: Delete chat.
    await A.go(`/chat/${withSam}`, () => A.seen('Sure. Send it over.'));
    await A.button('More').first().click();
    await A.tapIn("View Sam's profile", 'Delete chat');
    ok('F14: "Delete this chat?"', await A.waitSeen('Delete this chat?', 5000));
    ok('F14: "Messages are removed for you only. Sam isn\'t told."', await A.seen("Messages are removed for you only. Sam isn't told."));
    await shot(A, 'f14-delete-confirm');
    await A.tapIn('Delete this chat?', 'Delete');
    ok('F14: after Delete: Inbox on Chats', await until(() => onChats(A), 10000), A.at());
    ok('F14: the chat with Sam is gone from Chats', await until(async () => (await A.button(/^Sam\./).count()) === 0, 8000));
    const samSees = await messagesOf(acc.sam, withSam);
    const agrimSees = await messagesOf(acc.agrim, withSam);
    ok('F14: Sam still has every message; Agrim none', samSees.body.length === 3 && agrimSees.body.length === 0, `${samSees.body.length} / ${agrimSees.body.length}`);
    const back = `Back again (${stamp})`;
    await send(acc.sam, withSam, back);
    ok('F14: Sam\'s new message brings the chat back to Chats', await until(async () => (await A.button(/^Sam\./).count()) === 1, 20000));
    await A.button(/^Sam\./).first().click();
    await A.waitSeen(back, 8000);
    ok('F14: the chat shows only the new message', !(await A.seen('Sure. Send it over.')) && (await A.seen(back)));
    await A.go(`/person/${acc.sam.id}`, () => A.seen('Message'));
    await A.button('Message').first().click();
    ok('F14: Message on Sam\'s profile opens the same chat', await until(() => A.path() === `/chat/${withSam}`, 10000), A.at());

    // F6: report from a profile, without "Also block".
    const noorBefore = await notificationsFor(acc.noor.id);
    await A.go(`/person/${acc.noor.id}`, () => A.seen('Noor can introduce you'));
    await A.button('More').first().click();
    await A.tapIn('Noor', /^Report Noor/);
    await A.waitSeen('Send report', 5000);
    await A.page.getByRole('checkbox', { name: 'Also block Noor' }).first().click();
    await A.button('Send report').first().click();
    ok('F6: "Report sent" in place', await A.waitSeen('Report sent', 8000));
    ok('F6: "Thanks. Only the meshfolk team sees it. Noor isn\'t told."', await A.seen("Thanks. Only the meshfolk team sees it. Noor isn't told."));
    ok('F6: no block line without "Also block"', !(await A.seen("You've also blocked Noor.")));
    await shot(A, 'f6-report-sent');
    await A.page.keyboard.press('Enter');
    ok('F6: Enter on the sent state presses Done', await until(async () => (await A.dialogs()) === 0, 5000));
    ok('F6: Done stays on the profile', A.path() === `/person/${acc.noor.id}`, A.at());
    ok('F6: the reports row exists', (await reportsOf(acc.agrim.id, acc.noor.id)) === 1);

    // F20: remove Noor one way, from the profile.
    await A.go('/network/people', () => A.seen('Noor'));
    await A.button(/^Noor\./).first().click();
    await until(() => A.path() === `/person/${acc.noor.id}`, 8000);
    await A.button('More').first().click();
    await A.waitSeen('Remove from network', 5000);
    const pmenu = (await A.dialogButtons()).filter((l) => l !== 'Close');
    ok('F20: the profile menu: Remove, Report, Block, Cancel', ['Remove from network', 'Report Noor', 'Block Noor', 'Cancel'].every((o, i) => pmenu[i]?.startsWith(o)), pmenu.join(' | '));
    await A.tapIn('Noor', /^Remove from network/);
    ok('F20: "Remove Noor?"', await A.waitSeen('Remove Noor?', 5000));
    const radios = A.page.getByRole('dialog').last().getByRole('radio');
    const checked = [await radios.nth(0).getAttribute('aria-checked'), await radios.nth(1).getAttribute('aria-checked')];
    ok('F20: two radio rows, the first checked', (await radios.count()) === 2 && checked.join() === 'true,false', checked.join());
    await radios.nth(1).focus();
    await A.page.keyboard.press(' ');
    ok('F20: Space selects "For both of us"', (await radios.nth(1).getAttribute('aria-checked')) === 'true');
    await radios.nth(0).click();
    await shot(A, 'f20-remove-popup');
    await A.tapIn('Remove Noor?', 'Remove');
    ok('F20: the toast "Removed Noor."', await A.waitSeen('Removed Noor.', 8000));
    ok('F20: back to All people', A.path() === '/network/people', A.at());
    ok('F20: Noor gone from All people', await A.waitGone('Noor', 8000));
    const rowsLeft = await sql('select user_a, user_b from public.connections where (user_a = $1 and user_b = $2) or (user_a = $2 and user_b = $1)', [acc.agrim.id, acc.noor.id]);
    ok('F20: one way: only Noor\'s row is left', rowsLeft.length === 1 && rowsLeft[0].user_a === acc.noor.id, JSON.stringify(rowsLeft));
    const N = await as('noor');
    await N.go('/network/people', () => N.seen('Agrim'));
    ok('F20: Noor still sees Agrim', await N.seen('Agrim'));
    await N.go(`/person/${acc.agrim.id}`, () => N.seen('Message'));
    ok('F19/F20: no intro card and no Ask for Noor', !(await N.seen('Agrim can introduce you')) && (await N.button('Ask Agrim for help').count()) === 0);
    await shot(N, 'f20-noor-sees-agrim');
    await N.button('Message').first().click();
    await until(() => N.path().startsWith('/chat/'), 10000);
    await until(() => N.composer(), 10000);
    const hello = `Still here (${stamp})`;
    await typeAndSend(N, hello);
    await sleep(3000);
    ok('F20: Noor can still message Agrim', (await N.seen(hello)) && !(await N.seen(NOT_SENT)));
    ok('F6/F20: Noor got no notification', (await notificationsFor(acc.noor.id)) === noorBefore, `${noorBefore} -> ${await notificationsFor(acc.noor.id)}`);

    // F6 with "Also block", from All people; then F7.
    const kaiBefore = await notificationsFor(acc.kai.id);
    await A.go('/network/people', () => A.seen('Kai'));
    await A.button(/^Kai\./).first().click();
    await until(() => A.path() === `/person/${acc.kai.id}`, 8000);
    await A.button('More').first().click();
    await A.tapIn('Kai', /^Report Kai/);
    await A.button('Send report').first().click();
    ok('F6: "Report sent" with "You\'ve also blocked Kai."', (await A.waitSeen('Report sent', 8000)) && (await A.seen("You've also blocked Kai.")));
    await shot(A, 'f6-report-sent-blocked');
    await A.tapIn('Report sent', 'Done');
    ok('F6: Done goes back to All people', await until(() => A.path() === '/network/people', 8000), A.at());
    ok('F6: Kai gone from All people', await A.waitGone('Kai', 8000));
    ok('F6: the reports row exists, Kai got no notification', (await reportsOf(acc.agrim.id, acc.kai.id)) === 1 && (await notificationsFor(acc.kai.id)) === kaiBefore);
    await A.go('/profile', () => A.seen('Delete account'));
    ok('F7: the row "Blocked, 1"', await until(async () => (await A.button('Blocked, 1').count()) === 1, 8000));
    await A.page.getByText('Delete account', { exact: true }).scrollIntoViewIfNeeded();
    await shot(A, 'f7-profile-blocked-row');
    await A.button('Blocked, 1').first().click();
    ok('F7: the Blocked screen', await until(() => A.path() === '/profile/blocked', 8000), A.at());
    ok('F7: its caption', await A.waitSeen("They can't find, message or ask you. They aren't told.", 5000));
    ok('F7: Kai with "Unblock Kai"', (await A.seen('Kai')) && (await A.button('Unblock Kai').count()) === 1);
    await shot(A, 'f7-blocked');
    await A.button('Unblock Kai').first().click();
    ok('F7: no confirm; the toast', (await A.waitSeen('Unblocked. Scan in person to connect again.', 8000)) && (await A.dialogs()) === 0);
    ok('F7: then "Nobody blocked."', await A.waitSeen('Nobody blocked.', 8000));
    await shot(A, 'f7-nobody');
    await A.button('Back').first().click();
    ok('F7: Back to Your profile', await until(() => A.path() === '/profile', 8000), A.at());
    ok('F7: the Blocked row is gone', await until(async () => (await A.button(/^Blocked/).count()) === 0, 8000));

    // F14: Block from the direct chat with Dev, while Dev has it open (D15 race).
    const D = await as('dev');
    await D.go(`/chat/${withDev}`, () => D.composer());
    await A.go(`/chat/${withDev}`, () => A.seen('See you at the demo.'));
    await A.button('More').first().click();
    await A.tapIn('Dev', /^Block Dev/);
    await A.waitSeen('Block Dev?', 5000);
    await A.tapIn('Block Dev?', 'Block');
    ok('F14: Block from a chat goes to Inbox on Chats', await until(() => onChats(A), 10000), A.at());
    ok('F14: the chat with Dev is gone', await until(async () => (await A.button(/^Dev\./).count()) === 0, 8000));
    const late = `Hello? (${stamp})`;
    await typeAndSend(D, late);
    ok('D15: Dev\'s refused send leaves no "Not sent"', await until(async () => (await D.seen(NOT_CONNECTED)) && !(await D.seen(NOT_SENT)), 10000));
    ok('D15: and no composer, no trace of the message', (await D.composer()) === 0 && !(await D.seen(late)));
    const stored = await sql('select count(*) from public.messages where body = $1', [late]);
    ok('D15: the refused message is not stored', Number(stored[0].count) === 0);
    await shot(D, 'd15-dev-after-block');

    // D15: a block and a both-ways removal look the same to the other person.
    const cJ = (await rpc(acc.dev, 'open_direct_chat', { p_contact: acc.jun.id })).body;
    const cL = (await rpc(acc.dev, 'open_direct_chat', { p_contact: acc.lena.id })).body;
    for (const [who, c] of [[acc.jun, cJ], [acc.lena, cL]]) {
      await send(acc.dev, c, 'Hi, Dev here.');
      await send(who, c, 'Hi Dev.');
    }
    const J = await as('jun');
    const L = await as('lena');
    await J.go(`/chat/${cJ}`, () => J.composer());
    await L.go(`/chat/${cL}`, () => L.composer());
    const before = [await notificationsFor(acc.jun.id), await notificationsFor(acc.lena.id)];
    const blk = await rpc(acc.dev, 'block_user', { p_user: acc.jun.id });
    const rem = await rpc(acc.dev, 'remove_connection', { p_contact: acc.lena.id, p_both: true });
    ok('D15: Dev blocks Jun and removes Lena both ways', blk.ok && rem.ok, `${blk.status} ${rem.status}`);
    for (const [P, name] of [[J, 'Jun'], [L, 'Lena']]) {
      const t = `Are you there? (${stamp}-${name})`;
      await typeAndSend(P, t);
      ok(`D15: ${name}: no "Not sent", the not-connected line instead of the composer`, await until(async () => (await P.seen(NOT_CONNECTED)) && !(await P.seen(NOT_SENT)) && (await P.composer()) === 0, 10000));
      const n = await sql('select count(*) from public.messages where body = $1', [t]);
      ok(`D15: ${name}'s refused message is not stored`, Number(n[0].count) === 0);
    }
    await J.go(`/chat/${cJ}`, () => J.seen(NOT_CONNECTED));
    await L.go(`/chat/${cL}`, () => L.seen(NOT_CONNECTED));
    const [jText, lText] = [await J.body(), await L.body()];
    const btn = async (P) => (await P.page.getByRole('button').evaluateAll((bs) => bs.filter((b) => b.getClientRects().length > 0).map((b) => b.getAttribute('aria-label') || b.innerText.trim()))).join(' | ');
    const [jButtons, lButtons] = [await btn(J), await btn(L)];
    ok('D15: the blocked and the removed person see the same words', jText === lText, `${jText} || ${lText}`);
    ok('D15: and the same buttons', jButtons === lButtons, `${jButtons} || ${lButtons}`);
    ok('D15: neither has a composer', (await J.composer()) === 0 && (await L.composer()) === 0);
    ok('D15: neither got a notification', (await notificationsFor(acc.jun.id)) === before[0] && (await notificationsFor(acc.lena.id)) === before[1]);
    await shot(J, 'd15-jun-blocked');
    await shot(L, 'd15-lena-removed');

    // D15 with the offline queue (1): Priya sends while offline in her open chat with Sam; Sam
    // blocks her; back online, the queued send is refused and dropped.
    const cPS = (await rpc(acc.sam, 'open_direct_chat', { p_contact: acc.priya.id })).body;
    await send(acc.sam, cPS, 'Hi Priya, Sam here.');
    const P = await as('priya');
    await P.go(`/chat/${cPS}`, () => P.composer());
    await P.ctx.setOffline(true);
    await sleep(800);
    const queued = `Sent from the train (${stamp})`;
    await typeAndSend(P, queued);
    await sleep(1500);
    ok('D15 offline: Priya\'s message waits, no "Not sent"', !(await P.seen(NOT_SENT)), (await P.seen(queued)) ? 'shown while it waits' : 'not shown while it waits');
    const pb = await rpc(acc.sam, 'block_user', { p_user: acc.priya.id });
    await P.ctx.setOffline(false);
    ok(
      'D15 offline: back online after Sam\'s block: no "Not sent", no message, the line instead of the composer',
      pb.ok && (await until(async () => (await P.seen(NOT_CONNECTED)) && !(await P.seen(NOT_SENT)) && !(await P.seen(queued)) && (await P.composer()) === 0, 20000)),
      `${pb.status}`,
    );
    const nPS = await sql('select count(*) from public.messages where body = $1', [queued]);
    ok('D15 offline: the queued message is not stored', Number(nPS[0].count) === 0);
    await shot(P, 'd15-priya-queued-after-block');

    // D15 with the offline queue (2): Noor (removed one way, so she may still send) sends
    // offline and closes the app; Agrim then removes her both ways; the app starts again online
    // and the saved queue is refused and dropped.
    const noorChat = N.path();
    await N.ctx.setOffline(true);
    await sleep(800);
    const saved = `Queued before closing (${stamp})`;
    await typeAndSend(N, saved);
    await sleep(2500); // the persister writes at most once a second
    const inStore = await N.page.evaluate(() => JSON.parse(window.localStorage.getItem('meshfolk-query-cache') ?? 'null')?.clientState?.mutations?.length ?? 0);
    ok('D15 restart: Noor\'s message is saved in the offline queue', inStore >= 1, String(inStore));
    await N.page.close();
    const nr = await rpc(acc.agrim, 'remove_connection', { p_contact: acc.noor.id, p_both: true });
    await N.ctx.setOffline(false);
    const n2 = await N.ctx.newPage();
    const n2errors = [];
    n2.on('pageerror', (e) => n2errors.push(e.message));
    people.push({ errors: n2errors });
    await n2.goto(`${base}${noorChat}`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await n2.waitForFunction(() => document.querySelector('#root')?.childElementCount > 0, null, { timeout: 180000 });
    const n2seen = async (t) => (await n2.getByText(t, { exact: true }).filter({ visible: true }).count()) > 0;
    ok(
      'D15 restart: after the both-ways removal: no "Not sent", no message, the line instead of the composer',
      nr.ok &&
        (await until(
          async () =>
            (await n2seen(NOT_CONNECTED)) &&
            !(await n2seen(NOT_SENT)) &&
            !(await n2seen(saved)) &&
            (await n2.getByRole('textbox', { name: 'Message', exact: true }).filter({ visible: true }).count()) === 0,
          20000,
        )),
      `${nr.status}`,
    );
    await sleep(3000);
    const nN = await sql('select count(*) from public.messages where body = $1', [saved]);
    ok('D15 restart: the saved message is not stored', Number(nN[0].count) === 0);
    const left2 = await n2.evaluate(() => JSON.parse(window.localStorage.getItem('meshfolk-query-cache') ?? 'null')?.clientState?.mutations?.length ?? 0);
    ok('D15 restart: the queue is empty after', left2 === 0, String(left2));
    await sleep(450);
    await n2.screenshot({ path: path.join(out, `flow-${engine}-d15-noor-restart.png`) });

    // F6 from a chat, without "Also block": Done stays in the chat.
    await A.go(`/chat/${withSam}`, () => A.seen(back));
    await A.button('More').first().click();
    await A.tapIn("View Sam's profile", /^Report Sam/);
    await A.waitSeen('Send report', 5000);
    await A.page.getByRole('checkbox', { name: 'Also block Sam' }).first().click();
    await A.button('Send report').first().click();
    ok('F6: from a chat: "Report sent"', await A.waitSeen('Report sent', 8000));
    await A.tapIn('Report sent', 'Done');
    ok('F6: Done stays in the chat', await until(async () => (await A.dialogs()) === 0 && A.path() === `/chat/${withSam}`, 5000), A.at());

    // F20: both ways, from the direct chat menu.
    await A.button('More').first().click();
    await A.tapIn("View Sam's profile", /^Remove from network/);
    await A.waitSeen('Remove Sam?', 5000);
    await A.page.getByRole('dialog').last().getByRole('radio').nth(1).click();
    await A.tapIn('Remove Sam?', 'Remove');
    ok('F20: both ways from a chat: the toast "Removed Sam."', await A.waitSeen('Removed Sam.', 8000));
    ok('F20: Inbox on Chats', await until(() => onChats(A), 8000), A.at());
    ok('F20: the chat stays in Chats', await until(async () => (await A.button(/^Sam\./).count()) === 1, 8000));
    await A.button(/^Sam\./).first().click();
    ok('F20: read only for Agrim: the line, no composer', (await A.waitSeen(NOT_CONNECTED, 8000)) && (await A.composer()) === 0);
    const samChat = await rpc(acc.sam, 'get_chat', { p_conversation: withSam });
    ok('F20: read only for Sam too (can_send false)', samChat.ok && samChat.body.can_send === false, JSON.stringify(samChat.body?.can_send));
    await shot(A, 'f20-both-ways-chat');

    // F4: delete an account end to end.
    const email = `${world}.x${stamp}@meshfolk.test`;
    const up = await fetch(`${env.supabaseUrl}/auth/v1/signup`, {
      method: 'POST',
      headers: { apikey: env.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password: PASSWORD }),
    });
    const x = await auth(email);
    ok('F4: a new account signs up', up.ok && x.ok, `${up.status}`);
    await rpc(x, 'update_profile', { p_first_name: 'Rho', p_bio: null, p_tags: ['ceramics'], p_avatar: 3 });
    await rpc(x, 'mark_tour_done');
    const code = await rpc(x, 'create_qr_token');
    await rpc(acc.kai, 'redeem_qr_token', { p_token: code.body?.token });
    const rowsBefore = await sql('select count(*) from public.connections where user_a = $1 or user_b = $1', [x.id]);
    ok('F4: it has connection rows', Number(rowsBefore[0].count) === 2, rowsBefore[0].count);
    const X = await open(browser, email, viewport, scheme);
    people.push(X);
    await X.go('/profile', () => X.seen('Delete account'));
    await X.button('Delete account').first().click();
    await X.waitSeen('Delete your account?', 5000);
    await X.tapIn('Delete your account?', 'Delete account');
    ok('F4: after Delete account: Sign in', await until(() => ['/sign-in', '/'].includes(X.path()), 15000), X.at());
    const again = await auth(email);
    ok('F4: the account cannot sign in again', !again.ok, `${again.status}`);
    const left = await sql(
      `select (select count(*) from public.profiles where id = $1) as profiles,
              (select count(*) from public.connections where user_a = $1 or user_b = $1) as connections,
              (select count(*) from auth.users where id = $1) as users`,
      [x.id],
    );
    ok('F4: its profiles, connections and auth.users rows are gone', Object.values(left[0]).every((v) => Number(v) === 0), JSON.stringify(left[0]));

    const errs = people.flatMap((p) => p.errors);
    ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  } catch (e) {
    ok('the flow ran to the end', false, String(e.message).slice(0, 300));
  } finally {
    await browser.close();
  }
}

// ── look ──────────────────────────────────────────────────────────────────────────────

async function look(engine) {
  const world = 'r07l';
  seed(world, '--demo=accepted');
  const acc = {};
  for (const k of ['agrim', 'sam', 'noor', 'kai']) acc[k] = await auth(`${world}.${k}@meshfolk.test`);
  const group = (await rpc(acc.agrim, 'get_chats')).body.find((c) => c.kind === 'intro').id;
  const withSam = (await rpc(acc.agrim, 'open_direct_chat', { p_contact: acc.sam.id })).body;
  const withNoor = (await rpc(acc.agrim, 'open_direct_chat', { p_contact: acc.noor.id })).body;
  await send(acc.noor, withNoor, 'Hi Agrim.');
  await rpc(acc.agrim, 'block_user', { p_user: acc.kai.id });
  await rpc(acc.noor, 'block_user', { p_user: acc.agrim.id });
  // Brief 10 (F14 at 320): Mia, met by Agrim, with an empty direct chat ("Met in person, just now").
  const miaEmail = `${world}.m${engine[0]}${stamp}@meshfolk.test`;
  await fetch(`${env.supabaseUrl}/auth/v1/signup`, {
    method: 'POST',
    headers: { apikey: env.anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: miaEmail, password: PASSWORD }),
  });
  const mia = await auth(miaEmail);
  await rpc(mia, 'update_profile', { p_first_name: 'Mia', p_bio: null, p_tags: ['ceramics'], p_avatar: 4 });
  const miaCode = await rpc(mia, 'create_qr_token');
  await rpc(acc.agrim, 'redeem_qr_token', { p_token: miaCode.body?.token });
  const withMia = (await rpc(acc.agrim, 'open_direct_chat', { p_contact: mia.id })).body;

  const browser = await (engine === 'webkit' ? webkit : chromium).launch();
  try {
    for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 667 }, { width: 390, height: 844 }]) {
      for (const scheme of ['light', 'dark']) {
        const where = `${engine} ${viewport.width}x${viewport.height} ${scheme}`;
        const ok = (name, cond, detail) => check(where, name, cond, detail);
        const tag = `look-${engine}-${viewport.width}x${viewport.height}-${scheme}`;
        const A = await open(browser, acc.agrim.email, viewport, scheme);
        try {
          const flat = async (what) => {
            const s = await sideways(A);
            ok(`${what}: nothing wider than the window`, !s.overflow && s.wide === 0, JSON.stringify(s));
          };
          await A.go('/profile', () => A.seen('Delete account'));
          await A.page.getByText('Delete account', { exact: true }).scrollIntoViewIfNeeded();
          const xs = Object.values(await labelXs(A, ['Signed in with email', 'Blocked', 'Sign out', 'Delete account']));
          ok('Your profile: four foot labels at one x (UI-A: Appearance left the foot)', xs.every((x) => x !== null) && Math.max(...xs) - Math.min(...xs) <= 1, xs.join(','));
          await flat('Your profile');
          await A.shot(`${tag}-profile-foot`);
          await A.go('/profile/blocked', () => A.seen('Kai'));
          const unblock = await A.button('Unblock Kai').first().boundingBox();
          ok('Blocked: "Unblock Kai" inside the window', unblock && unblock.x + unblock.width <= viewport.width, JSON.stringify(unblock));
          await flat('Blocked');
          await A.shot(`${tag}-blocked`);
          // Brief 11 (F21 at 320): beside the Message pill "Introduced by Sam" wraps, never "…".
          await A.go('/network', () => A.page.getByRole('textbox', { name: 'Search your network' }).count());
          await A.page.getByRole('textbox', { name: 'Search your network' }).first().click();
          await A.page.keyboard.type('fundraising', { delay: 20 });
          await A.waitSeen('Already connected', 15000);
          await sleep(800);
          const intro = await wholeText(A, 'Introduced by Sam');
          const pill = await A.button('Message Priya').first().boundingBox();
          ok(
            'search: "Introduced by Sam" whole beside the Message pill',
            intro && !intro.cut && intro.lines === (viewport.width < 375 ? 2 : 1) && pill && intro.right <= pill.x && pill.x + pill.width <= viewport.width,
            JSON.stringify({ intro, pill }),
          );
          await flat('search');
          await A.shot(`${tag}-search-direct`);
          await A.go(`/person/${acc.sam.id}`, () => A.seen('Sam can introduce you'));
          await flat('Connection profile');
          await A.shot(`${tag}-person`);
          await A.button('More').first().click();
          await A.waitSeen('Remove from network', 5000);
          ok('profile menu: every button reachable', (await popupReachable(A)).length === 0);
          await A.shot(`${tag}-person-menu`);
          await A.tapIn('Sam', /^Remove from network/);
          await A.waitSeen('Remove Sam?', 5000);
          const missed = await popupReachable(A);
          ok('Remove: every button and radio reachable', missed.length === 0, missed.join(' | '));
          await flat('Remove');
          await A.page.getByRole('dialog').last().getByRole('radio').first().scrollIntoViewIfNeeded();
          await A.shot(`${tag}-remove`);
          await A.tapIn('Remove Sam?', 'Cancel');
          await until(async () => (await A.dialogs()) === 0, 5000);
          await A.button('More').first().click();
          await A.tapIn('Sam', /^Report Sam/);
          await A.waitSeen('Send report', 5000);
          await A.page.getByRole('checkbox', { name: 'Also block Sam' }).first().click();
          await A.button('Send report').first().click();
          await A.waitSeen('Report sent', 8000);
          await sleep(400);
          ok('Report sent: Done reachable', (await popupReachable(A)).length === 0);
          await A.shot(`${tag}-report-sent`);
          await A.tapIn('Report sent', 'Done');
          await until(async () => (await A.dialogs()) === 0, 5000);
          await A.go(`/chat/${withSam}`, () => A.seen('Sure. Send it over.'));
          await flat('direct chat');
          await A.shot(`${tag}-direct-chat`);
          await A.button('More').first().click();
          await A.waitSeen("View Sam's profile", 5000);
          const menuMissed = await popupReachable(A);
          ok('direct chat menu: every button reachable', menuMissed.length === 0, menuMissed.join(' | '));
          await A.shot(`${tag}-direct-menu`);
          await A.tapIn("View Sam's profile", 'Delete chat');
          await A.waitSeen('Delete this chat?', 5000);
          ok('Delete chat: both buttons reachable', (await popupReachable(A)).length === 0);
          await A.shot(`${tag}-delete-chat`);
          await A.tapIn('Delete this chat?', 'Cancel');
          await until(async () => (await A.dialogs()) === 0, 5000);
          // "Just now" lasts a minute: the meeting moves to now before each look.
          await sql('update public.connections set created_at = now() where (user_a = $1 and user_b = $2) or (user_a = $2 and user_b = $1)', [acc.agrim.id, mia.id]);
          await A.go(`/chat/${withMia}`, () => A.seen('Met in person, just now'));
          const direct = await headerTexts(A);
          ok('direct chat header: "Mia" over "Met in person, just now", nothing cut', wholeHeader(direct, ['Mia', 'Met in person, just now']), JSON.stringify(direct));
          await A.shot(`${tag}-direct-header`);
          await A.go(`/chat/${group}`, () => A.seen('Intro by Sam, 3 people'));
          const groupHead = await headerTexts(A);
          ok('group chat header: "Priya and Sam" over "Intro by Sam, 3 people", nothing cut', wholeHeader(groupHead, ['Priya and Sam', 'Intro by Sam, 3 people']), JSON.stringify(groupHead));
          await A.shot(`${tag}-group-header`);
          await A.button(/^Priya and Sam/).first().click();
          await A.waitSeen('People in this chat', 5000);
          ok('People in this chat: both rows reachable', (await popupReachable(A)).length === 0);
          await flat('People in this chat');
          await A.shot(`${tag}-people`);
          await A.page.keyboard.press('Escape');
          await A.go(`/chat/${withNoor}`, () => A.seen('Hi Agrim.'));
          const line = await A.page.getByText(NOT_CONNECTED, { exact: true }).first().boundingBox();
          ok('read-only chat: the line inside the window, no composer', line && line.y + line.height <= viewport.height && (await A.composer()) === 0, JSON.stringify(line));
          await flat('read-only chat');
          await A.shot(`${tag}-not-connected`);
          ok('no page errors', A.errors.length === 0, A.errors.slice(0, 2).join(' | '));
        } catch (e) {
          ok('the look pass ran to the end', false, String(e.message).slice(0, 300));
          await A.shot(`${tag}-failed`).catch(() => {});
        } finally {
          await A.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
}

if (!only || only === 'flow') {
  if (engines.includes('chromium')) await flow('chromium', { width: 375, height: 667 }, 'light');
  if (engines.includes('webkit')) await flow('webkit', { width: 390, height: 844 }, 'dark');
}
if (!only || only === 'look') {
  for (const engine of engines) await look(engine);
}
console.log(`\n${failed === 0 ? 'ALL PASS' : `${failed} FAILED`}  screenshots: ${out}`);
process.exit(failed === 0 ? 0 : 1);
