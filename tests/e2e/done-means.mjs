// The product's acceptance run ("Done means" in mf/meshfolk-handoff.md), in real browsers,
// through the UI only, plus the product checks a browser can make.
//
//   node tests/e2e/done-means.mjs [--base=http://localhost:8081] [--out=<dir>] [--stop=<step>]
//
// Three people (Agrim, Sam, Priya) sign up with fresh e2e<stamp>.<name>@meshfolk.test
// addresses and onboard through the app, each in their own Chromium context at 390 by 844.
// A fourth (Dev) joins later through a code link, for the checks that need someone new.
// Then the ten steps, then: the tap budget, confirmations, the guided tour, the /c/<token>
// link, AI switched off, closed requests and Past requests, leave, report and block, and
// light and dark screenshots. Last, a fifth (Mira) meets Sam, is introduced to Agrim, and
// deletes her account; the checks after it read her devices' and the others' screens.
//
// Prints one line per check (PASS, FAIL with the reason, SKIP with why), saves numbered
// screenshots and results.json into --out (default: a new folder in the OS temp folder), and
// exits 1 if any check failed. --stop=<n> ends after Done-means step n (for debugging).
//
// Needs: the app at --base (the dev server, or a served production export), the local
// Supabase stack from .env.local, Chromium from tests/e2e/node_modules (`npx playwright
// install chromium`), and the root dev dependencies jsqr and pngjs. The database URL from
// `supabase status` and `pg` from tests/backend/node_modules: Agrim asks Sam four times, so
// he skips the asking limits (private.ask_limit_exempt, fixes F24); before each ask his earlier
// asks to Sam are cancelled and moved 13 hours back (lib/asks.mjs freeToAsk), because the Ask
// pill shows the open ask and the cooldown that get_ask_status reports; and two requests move
// 8 days back (to see Past requests). Without them those checks fail or are skipped.
//
// Cameras: the one browser runs with Chromium's fake camera fed from a Y4M file in --out
// (--use-fake-device-for-media-stream and --use-file-for-fake-video-capture). A scan writes
// the owner's live code, read from their screen, into that file. No real camera is opened.
//
// Accounts are left in place after the run (their emails are printed at the start).
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { chromium } from 'playwright';

import { freeToAsk } from './lib/asks.mjs';
import { fakeCameraArgs, writeY4m } from './lib/camera.mjs';
import { defaultOutDir, localDbUrl, parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import {
  chatHas,
  dialogTexts,
  dialogsWithin,
  formatTag,
  inboxDot,
  onboard,
  openTab,
  readLiveCode,
  scanCode,
  search,
  sendMessage,
  signIn,
  signUpAndOnboard,
  skipTour,
  tab,
  tourDoneAt,
  videoOn,
} from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const stamp = Date.now().toString(36);
const out = path.resolve(String(args.out ?? defaultOutDir(stamp)));
const stopAfter = args.stop ? Number(args.stop) : Infinity;
mkdirSync(out, { recursive: true });
const env = readEnv();
const R = createReport(out);

const camFile = path.join(out, 'fake-camera.y4m');
writeY4m(camFile, null);
const launchArgs = fakeCameraArgs(camFile);
if (!launchArgs.includes('--use-fake-device-for-media-stream') || !launchArgs.some((a) => a.startsWith('--use-file-for-fake-video-capture='))) {
  throw new Error('refusing to start: the browser would not have the fake camera');
}
R.note(`base ${base}, out ${out}, browser args ${launchArgs.join(' ')}`);

// `channel: 'chromium'` (new headless): the headless shell has no video capture.
const browser = await chromium.launch({ channel: 'chromium', args: launchArgs });

const password = `e2e-${stamp}-pw`;
const mk = (name, extra = {}) =>
  new Person({ browser, name, email: `e2e${stamp}.${name.toLowerCase()}@meshfolk.test`, password, base, env, camera: true, ...extra });
const agrim = mk('Agrim', { record: true });
const sam = mk('Sam');
const priya = mk('Priya');
const dev = mk('Dev');
const everyone = [agrim, sam, priya, dev];
R.note(`accounts: ${everyone.map((p) => p.email).join(', ')} (password ${password})`);

const ids = {};
const faces = {};
const state = {}; // what later steps need from earlier ones
const blocked = new Set(); // names of failed steps that later steps need
const budget = []; // { goal, limit, taps: string[], who, note }

async function dumpOnFail(name, who) {
  for (const p of who) {
    if (!p?.page || p.page.isClosed()) continue;
    await R.shot(p.page, `FAIL-${p.label}-${name.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}`);
    try {
      const snap = await p.page.locator('body').ariaSnapshot({ timeout: 3000 });
      const { writeFileSync } = await import('node:fs');
      writeFileSync(path.join(out, `FAIL-${p.label}-${name.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}.aria.txt`), `${p.page.url()}\n${snap}`);
    } catch {
      // page gone
    }
  }
}

/** A check that needs earlier steps. who: people to screenshot when it fails. */
async function step(name, { needs = [], who = [], key } = {}, fn) {
  const missing = needs.filter((n) => blocked.has(n));
  if (missing.length) {
    if (key) blocked.add(key);
    return R.record(name, false, `not run: needs ${missing.join(', ')}`);
  }
  const ok = await R.check(name, fn);
  if (!ok) {
    if (key) blocked.add(key);
    await dumpOnFail(name, who);
  }
  return ok;
}

function addBudget(goal, limit, taps, who, note = '') {
  budget.push({ goal, limit, taps, who, note });
}

/** The mutual picks one candidate (the Vouch toggle) and taps the card's "Vouch for Agrim" (F26). */
async function vouchFor(p, name) {
  const pick = p.role('checkbox', `Vouch for ${name}`);
  await p.tap(pick, 'Vouch');
  expect(await waitFor(async () => (await pick.first().getAttribute('aria-checked')) === 'true', { timeout: 3000 }), `${name} is not picked`);
  await p.tap(p.button('Vouch for Agrim'), 'Vouch for Agrim');
}

/**
 * Agrim may ask Sam again from the UI (F24, brief 08): his open ask to Sam is cancelled and
 * his asks to Sam move past the 12-hour cooldown (lib/asks.mjs), then the cached ask status is
 * dropped so the next load reads it again. The exemption above lets the server take the ask
 * at once, but get_ask_status still reports the open ask and the cooldown, and the pill shows
 * what it reports.
 */
async function freeAgrimToAsk() {
  const s = await agrim.session();
  await freeToAsk(env, { token: s.accessToken, userId: s.userId, email: agrim.email }, ids.sam);
  await sleep(1200); // the persister writes at most once a second
  await agrim.page.evaluate(() => localStorage.removeItem('meshfolk-query-cache'));
}

/** Any state of the way to ask Sam: "Ask Sam", "Asked", "Ask again at 9:40" (F24). */
const anyAskSam = (p) => p.page.getByRole('button', { name: /^(Ask Sam|Asked Sam$)/ }).filter({ visible: true });

const asText = (v) => (typeof v === 'string' ? v : JSON.stringify(v));

/** Where Priya shows up in Agrim's world: DOM, local storage, received data. */
async function priyaLeaks(sinceIndex = 0) {
  const found = [];
  const page = agrim.page;
  const dom = await page.evaluate(() => document.documentElement.outerHTML);
  const storage = await page.evaluate(() => JSON.stringify({ ...localStorage }));
  if (ids.priya && dom.includes(ids.priya)) found.push('Priya id in DOM');
  if (/Priya/.test(dom)) found.push(`"Priya" in DOM: ...${dom.slice(Math.max(0, dom.indexOf('Priya') - 80), dom.indexOf('Priya') + 40)}...`);
  if (ids.priya && storage.includes(ids.priya)) found.push('Priya id in localStorage');
  if (/Priya/.test(storage)) found.push('"Priya" in localStorage');
  if (faces.priyaSig?.length) {
    const ds = await page.evaluate(() => [...document.querySelectorAll('path')].map((p) => p.getAttribute('d')));
    const hit = faces.priyaSig.filter((d) => ds.includes(d));
    if (hit.length) found.push(`Priya's face (monster ${faces.priya + 1}) drawn in Agrim's DOM`);
  }
  for (const r of agrim.received.slice(sinceIndex)) {
    if ((ids.priya && r.body.includes(ids.priya)) || /Priya/.test(r.body)) {
      found.push(`${r.kind} ${r.url.replace(env.supabaseUrl, '')}: ${r.body.slice(0, 160)}`);
    }
  }
  return found;
}

/** Path data of one monster face, from the avatar picker on Your profile. */
async function faceSignature(p, index) {
  return p.page
    .getByRole('button', { name: `Monster ${index + 1}`, exact: true })
    .filter({ visible: true })
    .first()
    .evaluate((btn) => [...btn.querySelectorAll('path')].map((x) => x.getAttribute('d')).filter((d) => d && d.length > 60).sort((a, b) => b.length - a.length).slice(0, 4));
}

/** The selected monster in the avatar picker (0-based), or null. */
async function selectedFace(p) {
  const btns = p.page.getByRole('button', { name: /^Monster \d$/ }).filter({ visible: true });
  const n = await btns.count();
  for (let i = 0; i < n; i++) {
    const b = btns.nth(i);
    const sel = (await b.getAttribute('aria-selected')) ?? (await b.getAttribute('aria-pressed'));
    if (sel === 'true') return Number((await b.getAttribute('aria-label')).split(' ')[1]) - 1;
  }
  return null;
}

async function profileFace(p) {
  const s = await p.session();
  const res = await fetch(`${env.supabaseUrl}/rest/v1/profiles?id=eq.${s.userId}&select=avatar`, {
    headers: { apikey: env.anonKey, Authorization: `Bearer ${s.accessToken}` },
  });
  const rows = await res.json();
  return rows?.[0]?.avatar ?? null;
}

try {
  // ── 0. Sign up and onboarding, through the app ──────────────────────────────────────────
  const plans = {
    priya: { p: priya, sentence: 'I have raised two seed rounds and can talk fundraising with any founder.', want: ['fundraising'], drop: ['design', 'product-design'] },
    sam: { p: sam, sentence: 'I help with design, branding and marketing for small teams.', want: ['design'], drop: ['fundraising'] },
    agrim: { p: agrim, sentence: 'I build mobile apps with React Native and TypeScript.', want: [], drop: ['fundraising', 'design'] },
  };
  for (const [key, plan] of Object.entries(plans)) {
    await plan.p.open();
    await step(`sign up and onboard ${plan.p.name} (email, name, sentence, tags) and land on Meet`, { who: [plan.p], key: `signup-${key}` }, async () => {
      const tags = await signUpAndOnboard(plan.p, plan, R);
      ids[key] = (await plan.p.session())?.userId;
      expect(ids[key], 'no session after onboarding');
      const first = await plan.p.waitSeen('Meet your first person.', 10000);
      expect(first, `Meet does not say "Meet your first person." (path ${plan.p.path()})`);
      for (const t of plan.want) expect(tags.includes(formatTag(t)), `tag ${t} missing: ${tags}`);
      await R.shot(plan.p.page, `${key}-meet-first-run`);
      return `tags: ${tags.join(', ')}; id ${ids[key]}`;
    });
  }

  const dbUrl = localDbUrl();
  let pg = null;
  try {
    pg = createRequire(path.join(repoRoot, 'tests/backend/package.json'))('pg');
  } catch {
    pg = null;
  }
  // F24: Agrim asks Sam three times in this run; the 12-hour cooldown would refuse the second.
  await step('Agrim skips the asking limits for this run (private.ask_limit_exempt)', { needs: ['signup-agrim'], key: 'no-limits' }, async () => {
    expect(dbUrl && pg, 'no database URL from `supabase status` or no pg in tests/backend');
    const client = new pg.Client({ connectionString: dbUrl });
    await client.connect();
    try {
      await client.query('insert into private.ask_limit_exempt (user_id) values ($1) on conflict do nothing', [ids.agrim]);
    } finally {
      await client.end();
    }
  });

  // The guided tour (fixes F17): it starts on Meet right after onboarding; onboard() saw its
  // first step and pressed "Skip tour" (lib/flows.mjs). tests/e2e/tour.mjs checks the rest.
  await step('tour: each new account sees "1 of 6", "Your code" on Meet right after onboarding', { needs: ['signup-agrim', 'signup-sam', 'signup-priya'] }, async () => {
    const seen = Object.fromEntries([agrim, sam, priya].map((p) => [p.name, p.firstTour]));
    expect(Object.values(seen).every((t) => t === '1 of 6 Your code'), JSON.stringify(seen));
    return JSON.stringify(seen);
  });
  await step('tour: after "Skip tour" it stays closed after a reload, and the server knows (tour_done_at)', { needs: ['signup-priya'], who: [priya], key: 'tour-skip' }, async () => {
    await priya.goto('/meet', { ready: () => priya.seen('Scan') });
    await sleep(2500);
    const after = await priya.tourStep();
    expect(!after, `after reload: ${after}`);
    const at = await tourDoneAt(priya);
    expect(at, 'tour_done_at is still null');
    return `tour_done_at ${at}`;
  });

  // Faces: make Priya's monster differ from Agrim's and Sam's, so "Priya's face is not in
  // Agrim's DOM" means something. Read from Your profile's avatar picker.
  await step('Priya\'s face is distinct from Agrim\'s and Sam\'s (Change avatar on Your profile)', { needs: ['signup-priya', 'signup-agrim', 'signup-sam'], who: [priya] }, async () => {
    faces.agrim = await profileFace(agrim);
    faces.sam = await profileFace(sam);
    faces.priya = await profileFace(priya);
    await priya.goto('/profile', { ready: () => priya.seen('Change avatar') });
    await priya.tap(priya.button('Change avatar'), 'Change avatar');
    await priya.page.getByRole('button', { name: 'Monster 1', exact: true }).first().waitFor({ timeout: 10000 });
    const before = await selectedFace(priya);
    let changed = '';
    if (faces.priya === faces.agrim || faces.priya === faces.sam) {
      const pick = [0, 1, 2, 3, 4, 5, 6, 7].find((i) => i !== faces.agrim && i !== faces.sam);
      await priya.tap(priya.button(`Monster ${pick + 1}`), 'monster');
      const save = priya.page.getByRole('dialog').getByRole('button').filter({ hasText: /^Save/ });
      await priya.tap(save, 'Save');
      await waitFor(async () => (await priya.dialogs()) === 0, { timeout: 8000 });
      faces.priya = await profileFace(priya);
      expect(faces.priya === pick, `avatar not saved: ${faces.priya} (wanted ${pick})`);
      changed = ` (changed to monster ${pick + 1})`;
      await priya.tap(priya.button('Change avatar'), 'Change avatar');
      await priya.page.getByRole('button', { name: 'Monster 1', exact: true }).first().waitFor({ timeout: 10000 });
    }
    faces.priyaSig = await faceSignature(priya, faces.priya);
    faces.samSig = await faceSignature(priya, faces.sam);
    await sleep(700);
    await R.shot(priya.page, 'priya-avatar-picker');
    await priya.closePopups();
    expect(faces.priyaSig.length > 0, 'no path data for the face');
    return `agrim ${faces.agrim}, sam ${faces.sam}, priya ${faces.priya}${changed}; picker showed ${before} selected`;
  });
  await priya.goto('/meet', { ready: () => priya.seen('Scan') }).catch(() => {});

  // ── 1. Sam scans Priya's QR. Both screens show Connected. ───────────────────────────────
  await step('1. Sam scans Priya\'s QR (fake camera fed from her live code); both show Connected', { needs: ['signup-sam', 'signup-priya'], who: [sam, priya], key: 's1' }, async () => {
    // Sam starts on Network so the tap budget row "Scan someone" counts from another tab.
    await openTab(sam, 'Network');
    const r = await scanCode(sam, priya, camFile, { measure: true });
    addBudget('Scan someone', 2, r.taps, 'Sam', 'from Network: Meet tab, Scan');
    const both = await priya.waitSeen("You're connected with Sam", 20000);
    await sleep(700);
    await R.shot(sam.page, 'step1-sam-connected');
    await R.shot(priya.page, 'step1-priya-connected');
    expect(both, 'Priya never saw "You\'re connected with Sam"');
    state.priyaLink = r.link;
    return `code ${r.link} (${r.left}s left when filmed); camera on -> Connected on Sam ${r.ms} ms (target under 1 s)`;
  });
  await sam.closePopups();
  await priya.closePopups();
  if (stopAfter <= 1) throw new Error('stop');

  // ── 2. Agrim scans Sam's QR. ────────────────────────────────────────────────────────────
  await step('2. Agrim scans Sam\'s QR; both show Connected', { needs: ['signup-agrim', 's1'], who: [agrim, sam], key: 's2' }, async () => {
    await openTab(sam, 'Meet');
    const r = await scanCode(agrim, sam, camFile);
    const both = await sam.waitSeen("You're connected with Agrim", 20000);
    await sleep(700);
    await R.shot(agrim.page, 'step2-agrim-connected');
    await R.shot(sam.page, 'step2-sam-connected');
    expect(both, 'Sam never saw "You\'re connected with Agrim"');
    return `camera on -> Connected ${r.ms} ms`;
  });
  await agrim.closePopups();
  await sam.closePopups();
  if (stopAfter <= 2) throw new Error('stop');

  // ── 3. Agrim searches for fundraising and sees Sam with "1 person can help". ────────────
  await step('3. Agrim searches "fundraising": Sam under "Through your connections" with "1 person can help"', { needs: ['s2'], who: [agrim], key: 's3' }, async () => {
    await openTab(agrim, 'Network');
    await sleep(1500);
    await R.shot(agrim.page, 'step3-agrim-network-bloom');
    state.s3SearchAt = Date.now();
    const taps = await agrim.measure('Search my network', async () => {
      await search(agrim, 'fundraising');
      expect(await agrim.waitSeen('1 person can help', 10000), 'no "1 person can help"');
    });
    state.askTaps = [...taps];
    addBudget('Search my network', 1, taps, 'Agrim', 'Network: search bar, then type');
    expect(await agrim.seen('Through your connections'), 'no "Through your connections" label');
    expect((await agrim.button('Ask Sam').count()) > 0, 'no "Ask Sam" pill');
    expect(await agrim.seen('Names stay private. Your contact picks who to introduce.'), 'privacy caption missing');
    await R.shot(agrim.page, 'step3-agrim-search-fundraising');
  });
  await step('3. Priya\'s name, face and id are nowhere in Agrim\'s DOM, storage or received data', { needs: ['s3'], who: [agrim] }, async () => {
    await sleep(2500); // let the AI refine and any late responses land
    const leaks = await priyaLeaks();
    expect(leaks.length === 0, leaks.join(' | '));
    // Control: the same face test finds Sam's face, which is on screen.
    const ds = await agrim.page.evaluate(() => [...document.querySelectorAll('path')].map((p) => p.getAttribute('d')));
    expect(faces.samSig?.some((d) => ds.includes(d)), 'control failed: Sam\'s face is not found by the face test, so the test proves nothing');
    const api = agrim.received.filter((r) => r.url.startsWith(env.supabaseUrl));
    return `checked ${agrim.received.length} responses and Realtime frames (${api.length} from Supabase); face signature ${faces.priyaSig?.length ?? 0} paths`;
  });
  if (stopAfter <= 3) throw new Error('stop');

  // ── 4. Agrim sends a request. Sam receives it. Agrim's request shows Waiting. ───────────
  await step('4. Agrim taps Ask Sam, sends; his request shows Waiting', { needs: ['s3'], who: [agrim], key: 's4' }, async () => {
    const taps = await agrim.measure('Ask', async () => {
      await agrim.tap(agrim.button('Ask Sam'), 'Ask Sam');
      const dialog = agrim.page.getByRole('dialog').filter({ visible: true });
      await dialog.first().waitFor({ timeout: 8000 });
      expect(await agrim.waitSeen('Sam knows 1 person who can help and picks who to introduce.', 5000), 'count line missing');
      expect(await agrim.seen('?'), 'no "?" in the chain');
      const field = dialog.getByRole('textbox').first();
      state.askMessage = await field.inputValue();
      expect(state.askMessage.trim().length > 0, 'no drafted message');
      await sleep(700);
      await R.shot(agrim.page, 'step4-agrim-ask-popup');
      state.before = await dialogTexts(agrim);
      await agrim.tap(agrim.button('Send to Sam'), 'Send to Sam');
    });
    addBudget('Ask for an introduction', 3, [...state.askTaps, ...taps], 'Agrim', 'search bar, Ask Sam, Send to Sam');
    const extra = await dialogsWithin(agrim, 1200, state.before);
    expect(extra.length === 0, `a dialog after Send to Sam: ${extra}`);
    expect(await waitFor(async () => agrim.path() === '/inbox', { timeout: 10000 }), `not on Inbox after sending: ${agrim.path()}`);
    expect(await agrim.waitSeen('You asked Sam', 10000), 'no "You asked Sam" row');
    expect(await agrim.waitSeen('Waiting', 10000), 'no Waiting pill');
    await R.shot(agrim.page, 'step4-agrim-inbox-waiting');
    return `drafted message: "${state.askMessage}"`;
  });
  await step('4. Sam receives the request (Inbox dot, live)', { needs: ['s4'], who: [sam], key: 's4b' }, async () => {
    if (sam.path() !== '/network') await openTab(sam, 'Network');
    expect(await waitFor(() => inboxDot(sam), { timeout: 20000 }), 'no dot on Sam\'s Inbox tab');
    await R.shot(sam.page, 'step4-sam-inbox-dot');
  });
  if (stopAfter <= 4) throw new Error('stop');

  // ── 5. Sam privately sees Priya as a candidate, picks her and vouches (with the confirm).
  await step('5. Sam: Inbox, Vouch on Priya, "Vouch for Agrim", confirm "Vouch for Agrim"', { needs: ['s4b'], who: [sam], key: 's5' }, async () => {
    const taps = await sam.measure('Vouch', async () => {
      await openTab(sam, 'Inbox');
      expect(await sam.waitSeen('Agrim asks for an introduction', 10000), 'no "Agrim asks for an introduction" card');
      expect(await sam.seen('Only you see who you might pick'), 'no "Only you see who you might pick"');
      expect(await sam.seen('Priya'), 'Priya is not among the candidates');
      await R.shot(sam.page, 'step5-sam-request-card');
      await vouchFor(sam, 'Priya');
      const confirm = sam.page.getByRole('dialog').filter({ visible: true });
      await confirm.first().waitFor({ timeout: 8000 });
      expect(await sam.waitSeen('Vouch for Agrim to Priya?', 5000), 'confirm title missing');
      state.vouchNote = await confirm.getByRole('textbox').first().inputValue().catch(() => '');
      await sleep(700);
      await R.shot(sam.page, 'step5-sam-vouch-confirm');
      await sam.tap(confirm.getByRole('button', { name: 'Vouch for Agrim', exact: true }), 'Vouch for Agrim');
    });
    // F26 puts a toggle before the card's button: the handoff's 3 becomes 4 (brief 08).
    addBudget('Vouch as the mutual', 4, taps, 'Sam', 'from Network: Inbox, Vouch toggle, Vouch for Agrim, confirm');
    expect(await waitFor(async () => (await sam.dialogs()) === 0, { timeout: 8000 }), 'confirm did not close');
    expect(await sam.waitGone('Agrim asks for an introduction', 10000), 'the card is still there after the vouch');
    await sleep(1500);
    state.samNoticeAfterVouch = await sam.seen('This request has closed.');
    await R.shot(sam.page, 'step5-sam-after-vouch');
    const server = await sam.rpc('get_inbox');
    const item = Array.isArray(server.body) ? server.body.find((r) => r.role === 'mutual') : null;
    expect(item?.outcome === 'vouched' && item?.target?.first_name === 'Priya', `server: ${asText(item ?? server.body).slice(0, 200)}`);
    return `note: "${state.vouchNote}"; server: outcome ${item.outcome}, status ${item.status}`;
  });
  await step('5. after a successful vouch Sam is not told "This request has closed."', { needs: ['s5'] }, async () => {
    expect(!state.samNoticeAfterVouch, 'Sam\'s Inbox shows "This request has closed." although the vouch succeeded and the request waits on Priya');
  });
  await step('5. after the vouch Agrim still sees Waiting and nothing of Priya', { needs: ['s5'], who: [agrim] }, async () => {
    await sleep(2500);
    expect(await agrim.seen('Waiting'), 'Agrim\'s row is no longer Waiting');
    const leaks = await priyaLeaks();
    expect(leaks.length === 0, leaks.join(' | '));
  });
  if (stopAfter <= 5) throw new Error('stop');

  // ── 6. Priya receives the introduction and accepts. ────────────────────────────────────
  await step('6. Priya: Inbox, Accept on "Sam vouches for Agrim"; no confirm; the group chat opens', { needs: ['s5'], who: [priya], key: 's6' }, async () => {
    await openTab(priya, 'Network');
    expect(await waitFor(() => inboxDot(priya), { timeout: 20000 }), 'no dot on Priya\'s Inbox tab');
    const taps = await priya.measure('Accept', async () => {
      await openTab(priya, 'Inbox');
      expect(await priya.waitSeen('Sam vouches for Agrim', 10000), 'no "Sam vouches for Agrim" card');
      if (state.vouchNote) expect(await priya.seen(state.vouchNote), `Sam's note "${state.vouchNote}" not on the card`);
      await R.shot(priya.page, 'step6-priya-card');
      await priya.tap(priya.button('Accept'), 'Accept');
    });
    addBudget('Accept as the target', 2, taps, 'Priya', 'from Network: Inbox, Accept');
    const extra = await dialogsWithin(priya, 1200);
    expect(extra.length === 0, `a dialog after Accept: ${extra}`);
    expect(await waitFor(async () => priya.path().startsWith('/chat/'), { timeout: 15000 }), `no chat after Accept: ${priya.path()}`);
    state.groupId = priya.path().split('/')[2];
    return `group chat ${state.groupId}`;
  });
  if (stopAfter <= 6) throw new Error('stop');

  // ── 7. A group chat opens with Agrim, Sam and Priya. All three can message. Read receipts
  //       and typing dots work.
  await step('7. the group chat opens with the system line and Sam\'s note first', { needs: ['s6'], who: [priya], key: 's7' }, async () => {
    expect(await priya.waitSeen('Sam introduced you. Everyone here can see this chat.', 10000), 'system line missing');
    if (state.vouchNote) expect(await priya.seen(state.vouchNote), 'Sam\'s note is not in the chat');
    await R.shot(priya.page, 'step7-priya-group-chat');
  });
  // "Open a chat: Inbox, chat (Chats is the default when nothing needs an answer)": tap
  // Inbox from another tab, and tap Chats only if Inbox did not open there.
  async function openChatFromInbox(p, rowName) {
    if ((await tab(p, 'Network').count()) === 0) await p.goto('/network', { ready: () => tab(p, 'Network').count() });
    await openTab(p, 'Network');
    let segment = null;
    let needsAnswer = null;
    const taps = await p.measure('Open a chat', async () => {
      await openTab(p, 'Inbox');
      await sleep(1500);
      segment = await p.page.getByRole('tablist', { name: 'Inbox', exact: true }).getByRole('tab', { selected: true }).first().textContent().catch(() => null);
      needsAnswer = await p.seen('Needs an answer');
      if (!/^Chats/.test(segment ?? '')) await p.tap(p.page.getByRole('tablist', { name: 'Inbox', exact: true }).getByRole('tab', { name: /^Chats/ }), 'Chats segment');
      const row = p.page.getByRole('button', { name: rowName }).filter({ visible: true });
      await row.first().waitFor({ timeout: 10000 });
      await p.tap(row, 'chat row');
    });
    return { taps, segment, needsAnswer };
  }
  await step('7. Agrim opens the group chat from Inbox', { needs: ['s7'], who: [agrim], key: 's7a' }, async () => {
    const r = await openChatFromInbox(agrim, /^Priya and Sam/);
    addBudget('Open a chat', 2, r.taps, 'Agrim', 'from Network after his request was accepted: Inbox, chat');
    state.agrimInbox = r;
    expect(await waitFor(async () => agrim.path() === `/chat/${state.groupId}`, { timeout: 10000 }), `Agrim at ${agrim.path()}`);
    expect(await agrim.waitSeen('Sam introduced you. Everyone here can see this chat.', 10000), 'system line missing for Agrim');
    return `Inbox opened on ${r.segment}; something needed an answer: ${r.needsAnswer}`;
  });
  await step('Inbox opens on Chats when nothing needs an answer (Agrim, after "Send to Sam" opened it on Requests earlier)', { needs: ['s7a'] }, async () => {
    expect(/^Chats/.test(state.agrimInbox.segment ?? '') || state.agrimInbox.needsAnswer, `opened on ${state.agrimInbox.segment} with nothing to answer; the Inbox tab keeps the ?segment=requests of the earlier push`);
  });
  await step('7. Sam opens the group chat from Inbox', { needs: ['s7'], who: [sam], key: 's7s' }, async () => {
    const r = await openChatFromInbox(sam, /^Agrim and Priya/);
    addBudget('Open a chat', 2, r.taps, 'Sam', 'from Network after he vouched: Inbox, chat');
    expect(await waitFor(async () => sam.path() === `/chat/${state.groupId}`, { timeout: 10000 }), `Sam at ${sam.path()}`);
    return `Inbox opened on ${r.segment}; something needed an answer: ${r.needsAnswer}`;
  });
  await step('7. all three can message, and each sees the others\' messages live', { needs: ['s7a', 's7s'], who: [agrim, sam, priya], key: 's7m' }, async () => {
    const lines = [
      [agrim, `Thanks Sam. Hi Priya! (${stamp})`],
      [priya, `Hi Agrim, happy to help. (${stamp})`],
      [sam, `Glad you two met. (${stamp})`],
    ];
    for (const [from, text] of lines) {
      await sendMessage(from, text);
      for (const to of [agrim, sam, priya]) {
        expect(await chatHas(to, text, 15000), `${to.name} never saw ${from.name}'s "${text}"`);
      }
    }
    await R.shot(agrim.page, 'step7-agrim-group-chat');
    await R.shot(sam.page, 'step7-sam-group-chat');
  });
  await step('7. read receipt: Agrim sees "Read HH:MM" under his newest message once both read it', { needs: ['s7m'], who: [agrim] }, async () => {
    const text = `Who wants coffee? (${stamp})`;
    await sendMessage(agrim, text);
    const receipt = agrim.page.getByText(/^Read \d{1,2}:\d{2}/).filter({ visible: true });
    const ok = await waitFor(async () => (await receipt.count()) > 0, { timeout: 20000 });
    const all = await agrim.page.getByText(/^(Read|Sent)\b/).filter({ visible: true }).allInnerTexts();
    await R.shot(agrim.page, 'step7-agrim-read-receipt');
    expect(ok, `no "Read 12:41" line; receipt lines: ${JSON.stringify(all)}`);
    return all.join(' | ');
  });
  await step('7. typing dots: Agrim sees "Priya is typing" while she types, and they go after', { needs: ['s7m'], who: [agrim, priya] }, async () => {
    const box = priya.role('textbox', 'Message').first();
    await box.click();
    await box.pressSequentially('I am typing slowly', { delay: 120 });
    const dots = agrim.page.getByRole('status', { name: 'Priya is typing' }).filter({ visible: true });
    const on = await waitFor(async () => (await dots.count()) > 0, { timeout: 10000, step: 100 });
    await R.shot(agrim.page, 'step7-agrim-typing-dots');
    expect(on, 'no typing dots on Agrim\'s screen');
    await box.fill('');
    const off = await waitFor(async () => (await dots.count()) === 0, { timeout: 15000 });
    expect(off, 'typing dots never went away');
  });
  if (stopAfter <= 7) throw new Error('stop');

  // ── 8. The new connection is introduced, shows "Not connected yet", cannot vouch onward.
  await step('8. Agrim taps the group header: "People in this chat", then Priya: her Introduced contact screen, "Not connected yet"', { needs: ['s7a'], who: [agrim], key: 's8' }, async () => {
    if (agrim.path() !== `/chat/${state.groupId}`) await agrim.goto(`/chat/${state.groupId}`);
    const header = agrim.page.getByRole('button', { name: /^Priya and Sam/ }).filter({ visible: true });
    await agrim.tap(header, 'chat header');
    // Fixes F14: the group header opens "People in this chat"; a row opens that person.
    expect(await agrim.waitSeen('People in this chat', 5000), 'no "People in this chat" popup');
    const people = agrim.page.getByRole('dialog').filter({ visible: true }).filter({ hasText: 'People in this chat' });
    expect((await people.getByRole('button', { name: 'Sam. Met in person', exact: true }).count()) === 1, 'no row "Sam. Met in person"');
    await R.shot(agrim.page, 'step8-agrim-people-in-chat');
    await agrim.tap(people.getByRole('button', { name: 'Priya. Introduced by Sam', exact: true }), 'Priya');
    expect(await waitFor(async () => agrim.path() === `/intro/${ids.priya}`, { timeout: 10000 }), `at ${agrim.path()}, wanted /intro/${ids.priya}`);
    expect(await agrim.waitSeen('Not connected yet', 10000), 'no "Not connected yet"');
    expect(await agrim.seen("You were introduced, not met. Scan each other's code in person to connect fully."), 'sub line missing');
    expect(await agrim.seen('Introduced by Sam'), 'no "Introduced by Sam"');
    const ask = await agrim.page.getByRole('button', { name: /Ask/ }).filter({ visible: true }).count();
    expect(ask === 0, 'the Introduced contact screen offers an Ask button');
    await R.shot(agrim.page, 'step8-agrim-introduced-contact');
  });
  await step('8. the connection is `introduced` on both sides (get_network with each one\'s own session)', { needs: ['s6'] }, async () => {
    const a = await agrim.rpc('get_network');
    const p = await priya.rpc('get_network');
    const toPriya = Array.isArray(a.body) ? a.body.find((c) => c.id === ids.priya) : null;
    const toAgrim = Array.isArray(p.body) ? p.body.find((c) => c.id === ids.agrim) : null;
    expect(toPriya?.kind === 'introduced', `Agrim -> Priya: ${asText(toPriya ?? a.body).slice(0, 200)}`);
    expect(toAgrim?.kind === 'introduced', `Priya -> Agrim: ${asText(toAgrim ?? p.body).slice(0, 200)}`);
    expect(!('bio' in (toPriya ?? {})) || !toPriya.bio, `Agrim receives Priya's sentence: ${toPriya.bio}`);
    return `introduced_by_name ${toPriya.introduced_by_name}`;
  });
  await step('8. All people: Priya with a dashed ring line "Introduced by Sam"; the bloom has Sam only', { needs: ['s6'], who: [agrim] }, async () => {
    await agrim.goto('/network/people', { ready: () => agrim.seen('Sam') });
    expect(await agrim.waitSeen('Priya', 8000), 'Priya not in All people');
    expect(await agrim.seen('Introduced by Sam'), 'no "Introduced by Sam" in All people');
    await R.shot(agrim.page, 'step8-agrim-all-people');
    await agrim.goto('/network', { ready: () => agrim.seen('All people') });
    await sleep(1500);
    const bloom = await agrim.bodyText();
    await R.shot(agrim.page, 'step8-agrim-bloom');
    expect(/\bSam\b/.test(bloom), 'Sam is not on the bloom');
    expect(!/\bPriya\b/.test(bloom), 'Priya (introduced) is on the bloom as a petal');
  });
  await step('search shows fresh results after an intro is accepted (Agrim repeats "fundraising")', { needs: ['s6'], who: [agrim] }, async () => {
    await agrim.goto('/network', { ready: () => agrim.role('textbox', 'Search your network').count() });
    const since = state.s3SearchAt ? Math.round((Date.now() - state.s3SearchAt) / 1000) : null;
    await search(agrim, 'fundraising');
    await sleep(2500);
    const stale = (await anyAskSam(agrim).count()) > 0;
    const priyaRow = (await agrim.page.getByRole('button', { name: 'Message Priya', exact: true }).count()) > 0;
    await R.shot(agrim.page, 'step8-agrim-search-fundraising-repeat');
    expect(!stale && priyaRow, `shows the result from step 3 (${since}s earlier): "Ask Sam, 1 person can help", no Priya; the server already returns Priya under direct and no through rows`);
  });
  await step('8. cannot vouch onward (UI): a new "fundraising" search shows Priya under "Already connected" with no Ask pill', { needs: ['s6'], who: [agrim] }, async () => {
    await agrim.goto('/network', { ready: () => agrim.role('textbox', 'Search your network').count() });
    await search(agrim, 'who knows fundraising');
    expect(await agrim.waitSeen('Already connected', 10000), 'no "Already connected"');
    expect((await agrim.page.getByRole('button', { name: 'Message Priya', exact: true }).count()) > 0, 'no Message pill for Priya');
    expect(await agrim.seen('Introduced by Sam'), 'Priya\'s row lacks "Introduced by Sam"');
    expect((await agrim.button('Ask Priya').count()) === 0, 'an "Ask Priya" pill is offered');
    expect(!(await agrim.seen('Through your connections')), 'a "Through your connections" row is still offered');
    await R.shot(agrim.page, 'step8-agrim-search-who-knows-fundraising');
  });
  await step('8. cannot vouch onward (direct calls): neither Agrim nor Priya can ask the other to vouch', { needs: ['s6'] }, async () => {
    const a = await agrim.rpc('create_intro_request', { p_mutual: ids.priya, p_message: 'Do you know anyone in fundraising?', p_tags: ['fundraising'] });
    const p = await priya.rpc('create_intro_request', { p_mutual: ids.agrim, p_message: 'Do you know anyone in mobile?', p_tags: ['mobile'] });
    expect(!a.ok, `Agrim could ask Priya: ${a.status} ${asText(a.body)}`);
    expect(!p.ok, `Priya could ask Agrim: ${p.status} ${asText(p.body)}`);
    return `Agrim -> ${a.status} ${asText(a.body).slice(0, 120)}; Priya -> ${p.status} ${asText(p.body).slice(0, 120)}`;
  });
  if (stopAfter <= 8) throw new Error('stop');

  // ── 9. Agrim searches for design, sees Sam by name and opens a direct chat in 2 taps. ───
  await step('9. Agrim searches "design": Sam by name under "Already connected"; Message opens the direct chat in 2 taps', { needs: ['s2'], who: [agrim], key: 's9' }, async () => {
    await agrim.goto('/network', { ready: () => agrim.role('textbox', 'Search your network').count() });
    await sleep(800);
    const taps = await agrim.measure('Message a direct match', async () => {
      await search(agrim, 'design', { clearFirst: false });
      expect(await agrim.waitSeen('Already connected', 10000), 'no "Already connected"');
      expect(await agrim.seen('Sam'), 'Sam not shown by name');
      await R.shot(agrim.page, 'step9-agrim-search-design');
      await agrim.tap(agrim.page.getByRole('button', { name: 'Message Sam', exact: true }), 'Message');
    });
    addBudget('Message a direct match', 2, taps, 'Agrim', 'search bar, Message');
    expect(await waitFor(async () => agrim.path().startsWith('/chat/'), { timeout: 10000 }), `no chat: ${agrim.path()}`);
    state.samChatId = agrim.path().split('/')[2];
    expect(state.samChatId !== state.groupId, 'opened the group chat, not a direct chat');
    const extra = await dialogsWithin(agrim, 800);
    expect(extra.length === 0, `a dialog on the way: ${extra}`);
    await sendMessage(agrim, `Hi Sam, a design question. (${stamp})`);
    expect(await sam.page.isClosed() === false, 'Sam gone');
    await R.shot(agrim.page, 'step9-agrim-direct-chat');
    return `taps: ${taps.join(', ')}; chat ${state.samChatId}`;
  });
  if (stopAfter <= 9) throw new Error('stop');

  // ── 10. Agrim signs in on a second device and sees the same network and chats. ──────────
  const agrim2 = new Person({ browser, name: 'Agrim', email: agrim.email, password, base, env, label: 'agrim-device2' });
  everyone.push(agrim2);
  await agrim2.open();
  await step('10. Agrim signs in on a second device (new context): same network and chats', { needs: ['s9', 's7m'], who: [agrim2], key: 's10' }, async () => {
    await signIn(agrim2);
    await agrim2.goto('/network/people', { ready: () => agrim2.seen('Sam') });
    expect(await agrim2.waitSeen('Priya', 8000), 'Priya missing on device 2');
    expect(await agrim2.seen('Introduced by Sam'), '"Introduced by Sam" missing on device 2');
    await R.shot(agrim2.page, 'step10-device2-all-people');
    await agrim2.goto('/inbox?segment=chats', { ready: () => agrim2.seen('Chats') });
    const group = agrim2.page.getByRole('button', { name: /^Priya and Sam/ }).filter({ visible: true });
    const direct = agrim2.page.getByRole('button', { name: /^Sam\b/ }).filter({ visible: true });
    expect(await waitFor(async () => (await group.count()) > 0, { timeout: 10000 }), 'group chat missing');
    expect(await waitFor(async () => (await direct.count()) > 0, { timeout: 5000 }), 'direct chat with Sam missing');
    await R.shot(agrim2.page, 'step10-device2-chats');
    await agrim2.tap(group, 'group');
    expect(await chatHas(agrim2, `Thanks Sam. Hi Priya! (${stamp})`, 10000), 'group messages missing on device 2');
    await R.shot(agrim2.page, 'step10-device2-group-chat');
  });
  await step('10. device 2: Inbox opens on Chats (nothing to answer) and the chat is one tap away', { needs: ['s10'], who: [agrim2] }, async () => {
    const r = await openChatFromInbox(agrim2, /^Priya and Sam/);
    addBudget('Open a chat', 2, r.taps, 'Agrim device 2', 'fresh app load, from Network: Inbox, chat');
    expect(/^Chats/.test(r.segment ?? ''), `opened on ${r.segment}`);
    return `Inbox opened on ${r.segment}`;
  });
  await step('tour: no tour on the second device (Agrim skipped it on the first)', { needs: ['s10'], who: [agrim2] }, async () => {
    const seen = [];
    for (const t of ['Network', 'Meet']) {
      await agrim2.goto(`/${t.toLowerCase()}`, { ready: () => agrim2.page.getByRole('tablist').count() });
      await sleep(2500);
      const tour = await agrim2.tourStep();
      if (tour) seen.push(`${t}: ${tour}`);
    }
    expect(seen.length === 0, seen.join(', '));
  });
  await agrim2.close();
  if (stopAfter <= 10) throw new Error('stop');

  // ═══ Product checks ═════════════════════════════════════════════════════════════════════
  R.note('product checks');

  // ── Tap budget rows the ten steps did not cover ────────────────────────────────────────
  await step('tap budget: Show my QR (Agrim, from Network: Meet)', { needs: ['s2'], who: [agrim] }, async () => {
    await agrim.goto('/network', { ready: () => agrim.seen('All people') });
    const taps = await agrim.measure('Show my QR', async () => {
      await openTab(agrim, 'Meet');
      await agrim.page.getByRole('img', { name: 'Your meshfolk code' }).filter({ visible: true }).first().waitFor({ timeout: 10000 });
    });
    addBudget('Show my QR', 1, taps, 'Agrim', 'from Network: Meet');
  });
  await step('tap budget: Find anyone you met (Agrim, from Meet: Network, All people, Sam)', { needs: ['s2'], who: [agrim] }, async () => {
    const taps = await agrim.measure('Find anyone you met', async () => {
      await openTab(agrim, 'Network');
      await agrim.tap(agrim.button('All people'), 'All people');
      await agrim.tap(agrim.page.getByRole('button', { name: /^Sam\. / }).filter({ visible: true }), 'Sam');
    });
    addBudget('Find anyone you met', 3, taps, 'Agrim', 'from Meet: Network, All people, person');
    expect(await waitFor(async () => agrim.path() === `/person/${ids.sam}`, { timeout: 10000 }), `at ${agrim.path()}`);
    expect(await agrim.waitSeen(/^Met in person/, 8000, { exact: false }), 'no "Met in person" line');
    expect((await anyAskSam(agrim).count()) > 0, 'no "Ask Sam for help" (or "Asked", "Ask again at") on Sam\'s profile');
    await R.shot(agrim.page, 'product-agrim-sam-profile');
  });
  await step('tap budget: Edit my tags (Agrim: your face, then the tag); no dialog; saved after a reload', { needs: ['signup-agrim'], who: [agrim] }, async () => {
    await agrim.goto('/network', { ready: () => agrim.seen('All people') });
    let before = [];
    const taps = await agrim.measure('Edit my tags', async () => {
      await agrim.tap(agrim.button('Your profile'), 'your face');
      await waitFor(async () => agrim.path() === '/profile', { timeout: 10000 });
      await agrim.button('Remove Typescript').first().waitFor({ timeout: 10000 });
      before = await dialogTexts(agrim);
      await agrim.tap(agrim.button('Remove Typescript'), 'Remove Typescript');
    });
    addBudget('Edit my tags', 2, taps, 'Agrim', 'from Network: your face, tag');
    const extra = await dialogsWithin(agrim, 1200, before);
    expect(extra.length === 0, `a dialog after removing a tag: ${extra}`);
    expect(await waitFor(async () => (await agrim.button('Remove Typescript').count()) === 0, { timeout: 5000 }), 'tag still there');
    await R.shot(agrim.page, 'product-agrim-profile-tag-removed');
    await sleep(1500);
    await agrim.goto('/profile', { ready: () => agrim.seen('Change avatar') });
    await sleep(1500);
    expect((await agrim.button('Remove Typescript').count()) === 0, 'the removed tag is back after a reload');
  });

  // ── The link path: /c/<token> for a signed-out person (Dev, new) and a signed-in one ──
  // A link must not connect two people with no human act: a signed-in person gets "Connect
  // with this person?" with "Connect" and "Not now"; only "Connect" redeems the code. The
  // older build connected on arrival. Both are handled here; the "asks first" checks fail on
  // the older build.
  await dev.open();
  async function metContact(p, otherId) {
    const net = await p.rpc('get_network');
    return Array.isArray(net.body) && net.body.some((c) => c.id === otherId && c.kind === 'met');
  }
  /** After opening a code link: 'confirm' | 'connected' | 'expired' | 'sign-in' | null. */
  async function linkOutcome(p, otherName, timeout = 20000) {
    return waitFor(async () => {
      if (await p.seen('Connect with this person?')) return 'confirm';
      if (await p.seen(`You're connected with ${otherName}`)) return 'connected';
      if (await p.seen('That code has expired')) return 'expired';
      if (['/sign-in', '/email'].includes(p.path())) return 'sign-in';
      return null;
    }, { timeout });
  }
  /** Press "Connect" on the link confirm (it must be the popup's filled button). */
  async function pressConnect(p) {
    const dlg = p.page.getByRole('dialog').filter({ visible: true }).filter({ hasText: 'Connect with this person?' });
    expect((await dlg.getByRole('button', { name: 'Not now', exact: true }).count()) > 0, 'the confirm has no "Not now"');
    await p.tap(dlg.getByRole('button', { name: 'Connect', exact: true }), 'Connect');
  }
  /** Press "Connect", wait for the confirm to close, then read what the link did. */
  async function connectOutcome(p, otherName) {
    await pressConnect(p);
    await p.waitGone('Connect with this person?', 8000);
    return linkOutcome(p, otherName, 15000);
  }
  await step('link, signed out: Dev opens Sam\'s code as a link, signs up, onboards, and ends up connected to Sam', { needs: ['s1'], who: [dev, sam], key: 'link-out' }, async () => {
    await openTab(sam, 'Meet').catch(() => sam.goto('/meet'));
    await sam.closePopups();
    const code = await readLiveCode(sam, { minLeft: 45 });
    expect(code.token, `no token in ${code.link}`);
    state.linkOrigin = new URL(code.link).origin;
    const t0 = Date.now();
    await dev.goto(`/c/${code.token}`);
    expect(await waitFor(async () => ['/sign-in', '/email'].includes(dev.path()), { timeout: 15000 }), `a signed-out link went to ${dev.path()}`);
    await R.shot(dev.page, 'product-dev-link-signed-out');
    await dev.tap(dev.button('Continue with email'), 'Continue with email');
    await dev.tap(dev.button('New here? Create an account'), 'Create an account');
    await dev.fill('Email', dev.email);
    await dev.fill('Password', dev.password);
    await dev.tap(dev.button('Create account'), 'Create account');
    const tags = await onboard(dev, { sentence: 'I work on climate startups and raised a pre-seed round last year.', want: ['climate', 'fundraising'], drop: ['design'] }, R);
    // The kept link takes Dev on from Meet to /c/<token>: the tour must not flash on Meet first.
    expect(dev.firstTour === null, `the tour showed on Meet before the link screen: ${dev.firstTour}`);
    ids.dev = (await dev.session())?.userId;
    const outcome = await linkOutcome(dev, 'Sam');
    const secs = Math.round((Date.now() - t0) / 1000);
    await sleep(700);
    await R.shot(dev.page, `product-dev-after-signup-link-${outcome}`);
    state.linkOut = { outcome, before: null };
    if (outcome === 'confirm') {
      state.linkOut.before = await metContact(dev, ids.sam);
      await pressConnect(dev);
      expect(await dev.waitSeen("You're connected with Sam", 20000), `after Connect Dev is at ${dev.path()} without Connected`);
    } else {
      expect(outcome === 'connected', `after onboarding: ${outcome} at ${dev.path()} (${secs}s after opening a code with ${code.left}s left)`);
    }
    expect(await sam.waitSeen("You're connected with Dev", 15000), 'Sam never saw "You\'re connected with Dev"');
    await sam.closePopups();
    await dev.closePopups();
    // The guided tour waits off the tabs (/c/<token>) and starts once Dev reaches Meet.
    const devTour = await skipTour(dev);
    expect(devTour === '1 of 6 Your code', `Dev's tour on Meet after the link: ${devTour}`);
    return `after onboarding: ${outcome === 'confirm' ? '"Connect with this person?" (new behaviour)' : 'connected on arrival (old behaviour)'}; Dev tags ${tags.join(', ')}; ${secs}s after opening the link; then the tour (${devTour})`;
  });
  await step('link, signed out: after sign-up the kept code asks "Connect with this person?" and connects nobody before "Connect"', { needs: ['link-out'] }, async () => {
    expect(state.linkOut.outcome === 'confirm', 'connected on arrival with no press (old behaviour)');
    expect(state.linkOut.before === false, 'a connection existed before "Connect" was pressed');
  });
  await step('link, signed in: Dev opens Priya\'s code as a link; after "Connect" both show Connected', { needs: ['link-out'], who: [dev, priya], key: 'link-in' }, async () => {
    await priya.goto('/meet', { ready: () => priya.seen('Scan') });
    const code = await readLiveCode(priya, { minLeft: 30 });
    state.priyaUsedToken = code.token;
    await dev.goto(`/c/${code.token}`);
    const outcome = await linkOutcome(dev, 'Priya');
    state.linkIn = { outcome, before: null, priyaSawEarly: null };
    if (outcome === 'confirm') {
      await sleep(1500);
      state.linkIn.before = (await metContact(dev, ids.priya)) || (await metContact(priya, ids.dev));
      state.linkIn.priyaSawEarly = await priya.seen("You're connected with Dev");
      await R.shot(dev.page, 'product-dev-link-confirm');
      await pressConnect(dev);
      expect(await dev.waitSeen("You're connected with Priya", 20000), `after Connect Dev is at ${dev.path()} without Connected`);
    } else {
      expect(outcome === 'connected', `Dev at ${dev.path()}: ${outcome}`);
    }
    expect(await waitFor(async () => dev.path() === '/meet', { timeout: 5000 }), `Dev landed on ${dev.path()}, not Meet`);
    expect(await priya.waitSeen("You're connected with Dev", 15000), 'Priya never saw "You\'re connected with Dev"');
    await sleep(700);
    await R.shot(dev.page, 'product-dev-connected-priya-link');
    await dev.closePopups();
    await priya.closePopups();
    return outcome === 'confirm' ? 'confirm, then Connect (new behaviour)' : 'connected on arrival (old behaviour)';
  });
  await step('link, signed in: "Connect with this person?" shows first, and nobody is connected before "Connect"', { needs: ['link-in'] }, async () => {
    expect(state.linkIn.outcome === 'confirm', 'connected on arrival with no press (old behaviour)');
    expect(state.linkIn.before === false && !state.linkIn.priyaSawEarly, `connected before the press: server ${state.linkIn.before}, Priya saw Connected ${state.linkIn.priyaSawEarly}`);
  });
  await step('link, used: opening the same code link again says "That code has expired" with "Scan again"', { needs: ['link-in'], who: [dev] }, async () => {
    await dev.goto(`/c/${state.priyaUsedToken}`);
    let outcome = await linkOutcome(dev, 'Priya', 15000);
    const first = outcome;
    if (outcome === 'confirm') outcome = await connectOutcome(dev, 'Priya');
    expect(outcome === 'expired', `outcome ${outcome} at ${dev.path()} (first ${first})`);
    expect(await dev.seen('Codes change every minute. Ask them to open Meet again, then scan the new one.'), 'expired body differs from the handoff');
    expect((await dev.button('Scan again').count()) > 0, 'no "Scan again"');
    await sleep(700);
    await R.shot(dev.page, 'product-dev-link-used');
    await dev.closePopups();
  });
  await step('the code\'s link uses EXPO_PUBLIC_WEB_URL as its origin', { needs: ['link-out'] }, async () => {
    expect(!env.webUrl || state.linkOrigin === new URL(env.webUrl).origin, `link origin ${state.linkOrigin}, EXPO_PUBLIC_WEB_URL ${env.webUrl}`);
    return `${state.linkOrigin}${state.linkOrigin !== new URL(base).origin ? ` (the app under test is ${base}; the script opens /c/<token> on the base)` : ''}`;
  });

  // ── Weak ties never vouch onward, seen in the UI: Priya met Dev, Agrim only knows Priya
  //    by introduction. Agrim's "climate" search offers Sam (who met Dev), never Priya.
  await step('cannot vouch onward (UI): Agrim searches "climate": through Sam only, no "Ask Priya"', { needs: ['link-in', 's6'], who: [agrim] }, async () => {
    await freeAgrimToAsk();
    await agrim.goto('/network', { ready: () => agrim.role('textbox', 'Search your network').count() });
    await search(agrim, 'climate');
    expect(await agrim.waitSeen('1 person can help', 10000), 'no "1 person can help" through Sam');
    expect(await waitFor(async () => (await agrim.button('Ask Sam').count()) > 0, { timeout: 8000 }), 'no "Ask Sam"');
    expect((await agrim.button('Ask Priya').count()) === 0, '"Ask Priya" is offered: a weak tie vouches onward');
    expect(!(await agrim.seen('Dev')), 'Dev\'s name shows: a second hop is named');
    await R.shot(agrim.page, 'product-agrim-search-climate');
  });

  // ── AI switched off ───────────────────────────────────────────────────────────────────
  await step('AI off: the `ai` function answers {"status":"unavailable"} without a key, at once', { needs: ['signup-agrim'] }, async () => {
    const s = await agrim.session();
    const t0 = Date.now();
    const res = await fetch(`${env.supabaseUrl}/functions/v1/ai`, {
      method: 'POST',
      headers: { apikey: env.anonKey, Authorization: `Bearer ${s.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'tags_from_bio', sentence: 'I help founders raise their seed round.' }),
    });
    const body = await res.text();
    const ms = Date.now() - t0;
    const seen = agrim.received.filter((r) => r.url.includes('/functions/v1/ai'));
    const statuses = [...new Set(seen.map((r) => `${r.status} ${r.body.slice(0, 40)}`))];
    expect(res.status === 200 && /"status":"unavailable"/.test(body), `${res.status} ${body.slice(0, 200)}`);
    return `${res.status} ${body} in ${ms} ms; ${seen.length} ai calls seen in Agrim's run: ${statuses.join('; ')}`;
  });
  await step('AI off: with every `ai` call held for 10 s, search results and the Ask draft still show at once', { needs: ['link-in'], who: [agrim] }, async () => {
    await agrim.page.route('**/functions/v1/ai', async (route) => {
      await sleep(10000);
      await route.abort().catch(() => {});
    });
    try {
      await freeAgrimToAsk();
      await agrim.goto('/network', { ready: () => agrim.role('textbox', 'Search your network').count() });
      const t0 = Date.now();
      await search(agrim, 'climate change');
      expect(await agrim.waitSeen('1 person can help', 5000), 'no results while AI is held');
      const ms = Date.now() - t0;
      await agrim.tap(agrim.button('Ask Sam'), 'Ask Sam');
      const dialog = agrim.page.getByRole('dialog').filter({ visible: true });
      await dialog.first().waitFor({ timeout: 5000 });
      const field = dialog.getByRole('textbox').first();
      const draft = await waitFor(async () => (await field.inputValue()).trim(), { timeout: 2000 });
      const send = dialog.getByRole('button', { name: 'Send to Sam', exact: true });
      const enabled = (await send.getAttribute('aria-disabled')) !== 'true';
      await sleep(700);
      await R.shot(agrim.page, 'product-agrim-ask-ai-held');
      await agrim.closePopups();
      expect(ms < 3000, `results took ${ms} ms`);
      expect(draft && enabled, `draft "${draft}", Send enabled ${enabled}`);
      return `results in ${ms} ms (typing included); draft "${draft}"`;
    } finally {
      await agrim.page.unroute('**/functions/v1/ai').catch(() => {});
    }
  });

  // ── Closed requests: the mutual passes on one, the target ignores another. Agrim sees
  //    the same thing for both, and both move to Past requests after 7 days.
  async function askSam(text) {
    await freeAgrimToAsk();
    await agrim.goto('/network', { ready: () => agrim.role('textbox', 'Search your network').count() });
    await search(agrim, text);
    expect(await agrim.waitSeen('1 person can help', 10000), `no "1 person can help" for "${text}"`);
    expect(await waitFor(async () => (await agrim.button('Ask Sam').count()) > 0, { timeout: 8000 }), `no "Ask Sam" for "${text}"`);
    await agrim.tap(agrim.button('Ask Sam'), 'Ask Sam');
    await agrim.page.getByRole('dialog').filter({ visible: true }).first().waitFor({ timeout: 8000 });
    await agrim.tap(agrim.button('Send to Sam'), 'Send to Sam');
    expect(await waitFor(async () => agrim.path() === '/inbox', { timeout: 10000 }), `not on Inbox: ${agrim.path()}`);
    const inbox = await agrim.rpc('get_inbox');
    const mine = inbox.body.filter((r) => r.role === 'requester' && r.status === 'waiting');
    expect(mine.length === 1, `waiting requests: ${mine.length}`);
    return mine[0].id;
  }
  /**
   * A fresh app load on Inbox right after a request reached this person: which segment opens,
   * and does the card show within 10 s? Then make sure the card is on screen (tap Requests).
   */
  async function freshInbox(p, cardText) {
    await p.goto('/inbox', { ready: () => p.page.getByRole('tablist', { name: 'Inbox', exact: true }).count() });
    const sawCard = await p.waitSeen(cardText, 10000);
    const segment = await p.page.getByRole('tablist', { name: 'Inbox', exact: true }).getByRole('tab', { selected: true }).first().textContent().catch(() => null);
    const seen = { sawCard, segment };
    if (!sawCard) {
      await R.shot(p.page, `product-${p.label}-fresh-inbox`);
      await p.tap(p.page.getByRole('tablist', { name: 'Inbox', exact: true }).getByRole('tab', { name: /^Requests/ }), 'Requests segment');
      expect(await p.waitSeen(cardText, 15000), `no "${cardText}" on Requests either`);
    }
    return seen;
  }
  await step('closed (ignore): Agrim asks Sam; Sam vouches for Dev; Dev taps Ignore and confirms', { needs: ['link-in'], who: [agrim, sam, dev], key: 'ignored' }, async () => {
    state.ignoredId = await askSam('seed fundraising');
    state.freshInbox = { sam: await freshInbox(sam, 'Agrim asks for an introduction') };
    expect(await sam.waitSeen('Dev', 8000), 'Dev is not a candidate');
    expect(!(await sam.seen('Priya')), 'Priya is offered as a candidate though she is already connected to Agrim');
    await vouchFor(sam, 'Dev');
    const confirm = sam.page.getByRole('dialog').filter({ visible: true });
    await confirm.first().waitFor({ timeout: 8000 });
    await sam.tap(confirm.getByRole('button', { name: 'Vouch for Agrim', exact: true }), 'Vouch for Agrim');
    state.freshInbox.dev = await freshInbox(dev, 'Sam vouches for Agrim');
    await dev.tap(dev.button('Ignore'), 'Ignore');
    const dlg = dev.page.getByRole('dialog').filter({ visible: true });
    await dlg.first().waitFor({ timeout: 8000 });
    expect(await dev.waitSeen('Ignore this introduction?', 5000), 'no "Ignore this introduction?" confirm');
    const words = await dlg.first().innerText();
    expect(/Agrim and Sam will only see that the request closed/.test(words), `confirm words: ${words.replace(/\s+/g, ' ')}`);
    const still = await dev.rpc('get_inbox');
    expect(still.body.find((r) => r.id === state.ignoredId)?.status === 'needs_answer', 'the request closed before the confirm');
    await sleep(700);
    await R.shot(dev.page, 'product-dev-ignore-confirm');
    await dev.tap(dlg.getByRole('button', { name: 'Ignore', exact: true }), 'confirm Ignore');
    expect(await dev.waitGone('Sam vouches for Agrim', 10000), 'the card stays after Ignore');
    await sleep(1000);
    state.devNoticeAfterIgnore = await dev.seen('This request has closed.');
    await R.shot(dev.page, 'product-dev-after-ignore');
  });
  await step('Inbox loaded fresh right after a request arrives opens on Requests with the card (Sam, then Dev)', { needs: ['ignored'] }, async () => {
    const { sam: s, dev: d } = state.freshInbox;
    const say = (n, r) => `${n}: opened on ${r.segment ?? '?'}, card ${r.sawCard ? 'shown' : 'not shown within 10 s'}`;
    expect(s.sawCard && d.sawCard, `${say('Sam', s)}; ${say('Dev', d)}`);
    return `${say('Sam', s)}; ${say('Dev', d)}`;
  });
  await step('closed (pass): Agrim asks Sam again; Sam taps Pass and confirms', { needs: ['ignored'], who: [agrim, sam], key: 'passed' }, async () => {
    state.passedId = await askSam('seed fundraising');
    state.freshInbox.samAgain = await freshInbox(sam, 'Agrim asks for an introduction');
    await sam.tap(sam.button('Pass'), 'Pass');
    const dlg = sam.page.getByRole('dialog').filter({ visible: true });
    await dlg.first().waitFor({ timeout: 8000 });
    expect(await sam.waitSeen("Pass on Agrim's request?", 5000), 'no "Pass on Agrim\'s request?" confirm');
    const still = await sam.rpc('get_inbox');
    expect(still.body.find((r) => r.id === state.passedId)?.status === 'needs_answer', 'the request closed before the confirm');
    await sleep(700);
    await R.shot(sam.page, 'product-sam-pass-confirm');
    await sam.tap(dlg.getByRole('button', { name: 'Pass', exact: true }), 'confirm Pass');
    expect(await sam.waitGone('Agrim asks for an introduction', 10000), 'the card stays after Pass');
    await sleep(1000);
    state.samNoticeAfterPass = await sam.seen('This request has closed.');
    await R.shot(sam.page, 'product-sam-after-pass');
    const a = state.freshInbox.samAgain;
    return `Sam's fresh Inbox load: opened on ${a.segment ?? '?'}, card ${a.sawCard ? 'shown' : 'not shown within 10 s'}`;
  });
  await step('after Pass or Ignore, the person who answered is not told "This request has closed."', { needs: ['passed'] }, async () => {
    expect(!state.samNoticeAfterPass && !state.devNoticeAfterIgnore, `Sam after Pass: ${state.samNoticeAfterPass}; Dev after Ignore: ${state.devNoticeAfterIgnore}`);
  });
  /**
   * Rows with a Closed pill: text and label (the time caption, "9:41", "Tue", "Nov 28", and
   * its spoken form replaced by <time>; brief 08 moved the time out of the second line) and
   * element shape.
   */
  async function closedRows(p) {
    return p.page.evaluate(() => {
      const leaves = [...document.querySelectorAll('div, span')].filter((e) => e.children.length === 0 && e.textContent === 'Closed' && e.offsetParent !== null);
      const walk = (n) => `${n.tagName}${n.getAttribute('role') ? `[${n.getAttribute('role')}]` : ''}(${[...n.children].map(walk).join(',')})`;
      const time = /^(\d{1,2}:\d{2}( [AP]M)?|(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)(day)?|Tue|Wed|Thu|Sat|[A-Z][a-z]{2} \d{1,2}(, \d{4})?)$/;
      return leaves.map((leaf) => {
        let n = leaf;
        while (n.parentElement && !/You asked/.test(n.innerText)) n = n.parentElement;
        const lines = n.innerText.split('\n').map((l) => l.trim()).filter(Boolean);
        const text = lines.map((l) => (time.test(l) ? '<time>' : l)).join(' | ');
        const label = (n.getAttribute('aria-label') ?? '').split('. ').map((part) => (time.test(part) ? '<time>' : part)).join('. ');
        return { text, raw: lines.join(' | '), shape: walk(n), label };
      });
    });
  }
  await step('closed: Agrim sees the same words and shape for the passed and the ignored request (UI and get_inbox)', { needs: ['passed'], who: [agrim] }, async () => {
    await agrim.goto('/inbox?segment=requests', { ready: () => agrim.seen('Your requests') });
    const rows = await waitFor(async () => {
      const r = await closedRows(agrim);
      return r.length === 2 ? r : null;
    }, { timeout: 10000 });
    await R.shot(agrim.page, 'product-agrim-two-closed');
    expect(rows && rows.length === 2, `closed rows: ${JSON.stringify(await closedRows(agrim)).slice(0, 300)}`);
    const [a, b] = rows;
    expect(a.text === b.text, `UI words differ: "${a.raw}" vs "${b.raw}"`);
    expect(a.shape === b.shape && a.label === b.label, 'UI rows differ in shape');
    const inbox = await agrim.rpc('get_inbox');
    const pick = (id) => {
      const r = { ...inbox.body.find((x) => x.id === id) };
      delete r.id;
      delete r.asked_at;
      return JSON.stringify(Object.keys(r).sort().map((k) => [k, r[k]]));
    };
    expect(pick(state.ignoredId) === pick(state.passedId), `get_inbox differs:\n${pick(state.ignoredId)}\n${pick(state.passedId)}`);
    return `both: "${a.raw}" / "${b.raw}" (only the time may differ)`;
  });
  if (!dbUrl || !pg) R.record('closed: Past requests after 7 days', 'skip', 'no database URL from `supabase status` or no pg in tests/backend');
  else await step('closed: after 7 days both leave Inbox and show in Past requests, identical (timestamps moved 8 days back in the database)', { needs: ['passed'], who: [agrim] }, async () => {
    const client = new pg.Client({ connectionString: dbUrl.replace('postgres:postgres@', 'supabase_admin:postgres@') });
    await client.connect();
    try {
      await client.query('begin');
      await client.query('set local session_replication_role = replica');
      const res = await client.query(
        `update public.intro_requests
            set created_at = created_at - interval '8 days',
                vouched_at = vouched_at - interval '8 days',
                closed_at = closed_at - interval '8 days'
          where id = any($1::uuid[]) and requester_id = $2`,
        [[state.ignoredId, state.passedId], ids.agrim],
      );
      await client.query(
        `update public.intro_targets
            set created_at = created_at - interval '8 days',
                answered_at = answered_at - interval '8 days',
                closed_at = closed_at - interval '8 days'
          where request_id = any($1::uuid[])`,
        [[state.ignoredId, state.passedId]],
      );
      await client.query('commit');
      expect(res.rowCount === 2, `moved ${res.rowCount} rows`);
    } finally {
      await client.end();
    }
    // The app keeps Inbox and Past requests fresh for 30 s (persisted). Real requests age
    // over 7 days; these aged in one step, so wait for the cached lists to go stale.
    await sleep(31000);
    await agrim.goto('/inbox?segment=requests', { ready: () => agrim.seen('Your requests') });
    await sleep(2000);
    const inInbox = await closedRows(agrim);
    expect(inInbox.length === 0, `${inInbox.length} closed rows still in Inbox`);
    await agrim.tap(agrim.button('Past requests'), 'Past requests');
    expect(await agrim.waitSeen('Requests leave Inbox 7 days after they close. Nothing here can be answered.', 10000), 'not on Past requests');
    const rows = await waitFor(async () => {
      const r = await closedRows(agrim);
      return r.length >= 2 ? r : null;
    }, { timeout: 8000 });
    await R.shot(agrim.page, 'product-agrim-past-requests');
    expect(rows, `Past requests: ${(await agrim.bodyText()).replace(/\s+/g, ' ').slice(0, 300)}`);
    expect(rows[0].text === rows[1].text && rows[0].shape === rows[1].shape, `rows differ: "${rows[0].raw}" vs "${rows[1].raw}"`);
    const past = await agrim.rpc('get_past_requests');
    const ours = past.body.filter((r) => [state.ignoredId, state.passedId].includes(r.id));
    expect(ours.length === 2 && ours.every((r) => r.status === 'closed'), `get_past_requests: ${asText(ours).slice(0, 300)}`);
  });

  // ── Mute (no dialog) and leaving a group chat (with a confirm) ─────────────────────────
  await step('mute in the group chat menu shows no extra dialog', { needs: ['s7m'], who: [priya] }, async () => {
    await priya.goto(`/chat/${state.groupId}`, { ready: () => priya.seen('Sam introduced you. Everyone here can see this chat.') });
    await priya.tap(priya.button('More'), 'More');
    const menu = priya.page.getByRole('dialog').filter({ visible: true });
    await menu.first().waitFor({ timeout: 8000 });
    await sleep(700);
    await R.shot(priya.page, 'product-priya-chat-menu');
    const before = await dialogTexts(priya);
    await priya.tap(priya.page.getByRole('button', { name: /^Mute\b/ }).filter({ visible: true }), 'Mute');
    // The menu may stay open, now offering "Unmute"; anything else (a confirm) is an extra dialog.
    const extra = (await dialogsWithin(priya, 1500, before)).filter((t) => !/^Group chat View .+ Unmute /.test(t));
    expect(extra.length === 0, `dialog after Mute: ${extra}`);
    const menuOpen = (await priya.dialogs()) > 0;
    const muted = await priya.page.getByRole('button', { name: /^Unmute\b/ }).filter({ visible: true }).count();
    return `menu ${menuOpen ? 'stays open and now offers Unmute' : 'closed'} (${muted ? 'Unmute shown' : 'no Unmute'})`;
  });
  await step('leave chat asks for confirmation, posts "Priya left", and removes her composer', { needs: ['s7m'], who: [priya, agrim] }, async () => {
    await priya.closePopups();
    await agrim.goto(`/chat/${state.groupId}`, { ready: () => agrim.seen('Sam introduced you. Everyone here can see this chat.') });
    await priya.tap(priya.button('More'), 'More');
    await priya.page.getByRole('dialog').filter({ visible: true }).first().waitFor({ timeout: 8000 });
    await priya.tap(priya.page.getByRole('button', { name: /^Leave chat\b/ }).filter({ visible: true }), 'Leave chat');
    expect(await priya.waitSeen('Leave this chat?', 5000), 'no "Leave this chat?" confirm');
    await sleep(700);
    await R.shot(priya.page, 'product-priya-leave-confirm');
    const dlg = priya.page.getByRole('dialog').filter({ visible: true }).filter({ hasText: 'Leave this chat?' });
    await priya.tap(dlg.getByRole('button', { name: 'Leave chat', exact: true }), 'confirm Leave chat');
    expect(await agrim.waitSeen('Priya left', 15000), 'Agrim never saw "Priya left"');
    await sleep(1500);
    expect(priya.path() !== `/chat/${state.groupId}` || (await priya.role('textbox', 'Message').count()) === 0, 'Priya still has a composer');
    await R.shot(agrim.page, 'product-agrim-priya-left');
  });

  // ── Block: Dev blocks Priya from her connection page; then the two cannot find, message
  //    or scan each other, and Priya sees no sign. Report: Dev reports Sam.
  await step('before the block: Dev and Priya have a direct chat', { needs: ['link-in'], who: [dev, priya], key: 'pre-block' }, async () => {
    await dev.goto(`/person/${ids.priya}`, { ready: () => dev.seen('Priya') });
    await dev.tap(dev.button('Message'), 'Message');
    expect(await waitFor(async () => dev.path().startsWith('/chat/'), { timeout: 10000 }), `Dev at ${dev.path()}`);
    state.devPriyaChat = dev.path().split('/')[2];
    await sendMessage(dev, `Hi Priya, Dev here. (${stamp})`);
    await priya.goto(`/chat/${state.devPriyaChat}`, { ready: () => priya.seen(`Hi Priya, Dev here. (${stamp})`) });
  });
  await step('tap budget: Block (Dev: Priya in All people, More, Block Priya, confirm "Block")', { needs: ['pre-block'], who: [dev], key: 'blocked' }, async () => {
    await dev.goto('/network/people', { ready: () => dev.seen('Priya') });
    let confirmSeen = false;
    const taps = await dev.measure('Report or block', async () => {
      await dev.tap(dev.page.getByRole('button', { name: /^Priya\. / }).filter({ visible: true }), 'Priya');
      await waitFor(async () => dev.path() === `/person/${ids.priya}`, { timeout: 10000 });
      await dev.tap(dev.button('More'), 'More');
      await dev.tap(dev.page.getByRole('button', { name: /^Block Priya\b/ }).filter({ visible: true }), 'Block Priya');
      confirmSeen = await dev.waitSeen('Block Priya?', 5000);
      await sleep(700);
      await R.shot(dev.page, 'product-dev-block-confirm');
      const dlg = dev.page.getByRole('dialog').filter({ visible: true }).filter({ hasText: 'Block Priya?' });
      await dev.tap(dlg.getByRole('button', { name: 'Block', exact: true }), 'Block');
      state.blockAt = Date.now();
    });
    addBudget('Report or block (block)', 4, taps, 'Dev', 'Name, More, Block Priya, Block');
    expect(confirmSeen, 'no "Block Priya?" confirm');
    expect(await waitFor(async () => (await dev.dialogs()) === 0, { timeout: 8000 }), 'the confirm stays open');
    await sleep(1500);
    await R.shot(dev.page, 'product-dev-after-block');
    expect(!(await dev.seen('Priya')), `Priya still shows for Dev at ${dev.path()}`);
  });
  await step('after the block: they cannot find each other (All people and search, both ways)', { needs: ['blocked'], who: [dev, priya] }, async () => {
    await dev.goto('/network/people', { ready: () => dev.page.getByRole('textbox').count() });
    await sleep(1000);
    expect(!(await dev.seen('Priya')), 'Priya in Dev\'s All people');
    await dev.goto('/network', { ready: () => dev.role('textbox', 'Search your network').count() });
    await search(dev, 'fundraising rounds');
    await sleep(2500);
    const devSees = await dev.bodyText();
    await R.shot(dev.page, 'product-dev-search-after-block');
    expect(!/Priya/.test(devSees), 'Dev\'s search shows Priya');
    expect(!(await dev.seen('1 person can help')), 'Dev\'s search still counts Priya through Sam');
    await priya.goto('/network', { ready: () => priya.role('textbox', 'Search your network').count() });
    await search(priya, 'climate');
    await sleep(2500);
    const priyaSees = await priya.bodyText();
    await R.shot(priya.page, 'product-priya-search-after-block');
    expect(!/\bDev\b/.test(priyaSees), 'Priya\'s search shows Dev');
    expect(!(await priya.seen('1 person can help')), 'Priya\'s search still counts Dev through Sam');
    await priya.goto('/network/people', { ready: () => priya.page.getByRole('textbox').count() });
    await sleep(1000);
    state.priyaListShowsDev = await priya.seen('Dev');
    if (state.priyaListShowsDev) {
      // The blocked person gets no signal, so her list can be her cached one: ask the server.
      const net = await priya.rpc('get_network');
      const serverHasDev = Array.isArray(net.body) && net.body.some((c) => c.id === ids.dev);
      const secs = Math.round((Date.now() - state.blockAt) / 1000);
      expect(false, `Dev in Priya's All people ${secs}s after the block; her get_network ${serverHasDev ? 'still returns Dev' : 'no longer returns Dev (the list on screen is cached)'}`);
    }
  });
  await step('after the block: the server hides each from the other (get_network both ways, own sessions)', { needs: ['blocked'] }, async () => {
    const devNet = await dev.rpc('get_network');
    const priyaNet = await priya.rpc('get_network');
    const has = (r, id) => Array.isArray(r.body) && r.body.some((c) => c.id === id);
    expect(devNet.ok && priyaNet.ok, `get_network: Dev ${devNet.status}, Priya ${priyaNet.status}`);
    expect(!has(devNet, ids.priya), 'Dev\'s get_network returns Priya');
    expect(!has(priyaNet, ids.dev), 'Priya\'s get_network returns Dev');
  });
  await step('after the block: Priya\'s All people drops Dev once her cached list is past 30 s (reload)', { needs: ['blocked'], who: [priya] }, async () => {
    const wait = state.blockAt + 31000 - Date.now();
    if (wait > 0) await sleep(wait);
    await priya.goto('/network/people', { ready: () => priya.page.getByRole('textbox').count() });
    const gone = await waitFor(async () => !(await priya.seen('Dev')), { timeout: 8000 });
    await R.shot(priya.page, 'product-priya-people-after-block-31s');
    expect(gone, `Dev still in Priya's All people ${Math.round((Date.now() - state.blockAt) / 1000)}s after the block`);
    return `${state.priyaListShowsDev ? 'Dev showed at first, gone' : 'Dev never showed; gone'} ${Math.round((Date.now() - state.blockAt) / 1000)}s after the block`;
  });
  // Brief 03 D15: a block refuses sends both ways, so Priya's side of the old chat reads exactly
  // like a both-ways removal (fixes F20): the history, no composer, the not-connected line.
  // tests/e2e/people.mjs proves the two screens are the same.
  await step('after the block: Priya\'s old chat with Dev reads like a both-ways removal: history, no composer, "You\'re not connected. ...", no "Not sent"', { needs: ['blocked'], who: [dev, priya] }, async () => {
    await priya.goto(`/chat/${state.devPriyaChat}`, { ready: () => priya.seen(`Hi Priya, Dev here. (${stamp})`) });
    expect(await priya.waitSeen("You're not connected. Scan each other's code in person to connect again.", 10000), 'no not-connected line');
    expect((await priya.role('textbox', 'Message').count()) === 0, 'Priya still has a composer');
    expect(!(await priya.seen('Not sent. Tap to try again.')), 'Priya sees "Not sent"');
    const t = await priya.bodyText();
    expect(!/block/i.test(t), 'a word about blocking in Priya\'s chat');
    await R.shot(priya.page, 'product-priya-chat-after-block');
    const priyaRpc = await priya.rpc('get_chat', { p_conversation: state.devPriyaChat });
    expect(priyaRpc.ok && priyaRpc.body?.can_send === false, `Priya's get_chat: ${priyaRpc.status} can_send ${priyaRpc.body?.can_send}`);
    await dev.goto('/inbox?segment=chats', { ready: () => dev.seen('Chats') });
    await sleep(1500);
    const devChats = await dev.bodyText();
    await R.shot(dev.page, 'product-dev-chats-after-block');
    expect(!/Priya/.test(devChats), 'Dev\'s Chats still list Priya');
    const devRpc = await dev.rpc('get_chat', { p_conversation: state.devPriyaChat });
    return `Dev get_chat on the old chat: ${devRpc.status} ${asText(devRpc.body).slice(0, 120)}`;
  });
  await step('after the block: direct calls with their own sessions are refused (open_direct_chat, create_intro_request)', { needs: ['blocked'] }, async () => {
    const a = await priya.rpc('open_direct_chat', { p_contact: ids.dev });
    const b = await dev.rpc('open_direct_chat', { p_contact: ids.priya });
    const c = await priya.rpc('create_intro_request', { p_mutual: ids.dev, p_message: 'Anyone in climate?', p_tags: [] });
    expect(!a.ok && !b.ok && !c.ok, `Priya open: ${a.status}; Dev open: ${b.status}; Priya request: ${c.status}`);
    return `${a.status} ${asText(a.body).slice(0, 80)} | ${b.status} | ${c.status} ${asText(c.body).slice(0, 80)}`;
  });
  await step('after the block: Priya scans Dev\'s live code and gets the generic "That code has expired"; Dev sees nothing', { needs: ['blocked'], who: [priya, dev] }, async () => {
    await dev.goto('/meet', { ready: () => dev.seen('Scan') });
    await priya.goto('/meet', { ready: () => priya.seen('Scan') });
    const r = await scanCode(priya, dev, camFile, { expect: 'expired' });
    await sleep(700);
    await R.shot(priya.page, 'product-priya-scan-blocked');
    await sleep(3000);
    expect(!(await dev.seen("You're connected with Priya")), 'Dev sees Connected');
    await priya.closePopups();
    await priya.tap(priya.button('Close camera'), 'Close camera').catch(() => {});
    return `expired popup ${r.ms} ms after the camera started`;
  });
  await step('after the block: Dev opens Priya\'s live code link and gets "That code has expired"', { needs: ['blocked'], who: [dev] }, async () => {
    await priya.goto('/meet', { ready: () => priya.seen('Scan') });
    const code = await readLiveCode(priya, { minLeft: 20 });
    await dev.goto(`/c/${code.token}`);
    let outcome = await linkOutcome(dev, 'Priya', 15000);
    const first = outcome;
    if (outcome === 'confirm') outcome = await connectOutcome(dev, 'Priya');
    await sleep(700);
    await R.shot(dev.page, 'product-dev-link-blocked');
    expect(outcome === 'expired', `outcome ${outcome} (Dev at ${dev.path()}; first ${first})`);
    expect(!(await priya.seen("You're connected with Dev")), 'Priya sees Connected');
    await dev.closePopups();
  });
  await step('after the block: no word of it anywhere Priya looks (Network, Inbox, chats, profile)', { needs: ['blocked'], who: [priya] }, async () => {
    const hits = [];
    for (const p of ['/network', '/inbox?segment=requests', '/inbox?segment=chats', `/chat/${state.devPriyaChat}`, '/profile']) {
      await priya.goto(p);
      await sleep(1500);
      const t = await priya.bodyText();
      if (/block/i.test(t)) hits.push(`${p}: ${t.match(/.{0,40}block.{0,40}/i)[0]}`);
    }
    expect(hits.length === 0, hits.join(' | '));
  });
  await step('tap budget: Report (Dev: Sam in All people, More, Report Sam, Send report; "Also block" is on by default)', { needs: ['link-out'], who: [dev, sam] }, async () => {
    await dev.goto('/network/people', { ready: () => dev.seen('Sam') });
    let before = [];
    const taps = await dev.measure('Report or block', async () => {
      await dev.tap(dev.page.getByRole('button', { name: /^Sam\. / }).filter({ visible: true }), 'Sam');
      await waitFor(async () => dev.path() === `/person/${ids.sam}`, { timeout: 10000 });
      await dev.tap(dev.button('More'), 'More');
      await dev.tap(dev.page.getByRole('button', { name: /^Report Sam\b/ }).filter({ visible: true }), 'Report Sam');
      expect(await dev.waitSeen("Sam isn't told who reported. The meshfolk team reads every report.", 5000), 'report popup missing');
      await sleep(700);
      await R.shot(dev.page, 'product-dev-report-popup');
      before = await dialogTexts(dev);
      await dev.tap(dev.button('Send report'), 'Send report');
    });
    addBudget('Report or block (report)', 4, taps, 'Dev', 'Name, More, Report Sam, Send report');
    // Fixes F6: the same popup changes in place to "Report sent"; no other popup opens.
    expect(await dev.waitSeen('Report sent', 8000), 'no "Report sent"');
    expect(await dev.seen("Thanks. Only the meshfolk team sees it. Sam isn't told."), 'no "Thanks. ..." line');
    expect(await dev.seen("You've also blocked Sam."), 'no "You\'ve also blocked Sam."');
    const extra = (await dialogsWithin(dev, 1000, before)).filter((t) => !t.startsWith('Report sent'));
    expect(extra.length === 0, `another dialog after Send report: ${extra}`);
    await sleep(700);
    await R.shot(dev.page, 'product-dev-report-sent');
    // Done is not counted: the report and the block are done at "Send report".
    await dev.page.getByRole('dialog').filter({ visible: true }).getByRole('button', { name: 'Done', exact: true }).first().click();
    expect(await waitFor(async () => (await dev.dialogs()) === 0, { timeout: 5000 }), 'the popup stays after Done');
    expect(await waitFor(async () => dev.path() === '/network/people', { timeout: 8000 }), `after Done Dev is at ${dev.path()}, not All people`);
    await sleep(1000);
    await R.shot(dev.page, 'product-dev-after-report');
    expect(!(await dev.seen('Sam')), `Sam still shows for Dev at ${dev.path()} (Also block was on)`);
    await sam.goto('/network', { ready: () => sam.seen('All people') });
    const t = await sam.bodyText();
    expect(!/report|block/i.test(t), 'Sam sees a word about it');
  });

  // ── Light and dark: the main screens, for a person with a full network ─────────────────
  await step('light and dark screenshots of the main screens (look at them)', { needs: ['s10'] }, async () => {
    const storage = await agrim.ctx.storageState();
    const screens = [
      ['network', '/network'],
      ['people', '/network/people'],
      ['meet', '/meet'],
      ['inbox-requests', '/inbox?segment=requests'],
      ['inbox-chats', '/inbox?segment=chats'],
      ['group-chat', `/chat/${state.groupId}`],
      ['direct-chat', `/chat/${state.samChatId}`],
      ['person-sam', `/person/${ids.sam}`],
      ['intro-priya', `/intro/${ids.priya}`],
      ['profile', '/profile'],
      ['past-requests', '/inbox/past-requests'],
    ];
    const shots = [];
    for (const dark of [false, true]) {
      const p = new Person({ browser, name: 'Agrim', email: agrim.email, password, base, env, dark, label: `agrim-${dark ? 'dark' : 'light'}` });
      everyone.push(p);
      await p.open(storage);
      for (const [name, url] of screens) {
        await p.goto(url).catch(() => {});
        await sleep(2000);
        shots.push(await R.shot(p.page, `${dark ? 'dark' : 'light'}-${name}`));
      }
      await p.close();
      const out = new Person({ browser, name: 'Out', email: '', password, base, env, dark, label: `signed-out-${dark ? 'dark' : 'light'}` });
      everyone.push(out);
      await out.open();
      for (const [name, url] of [['sign-in', '/sign-in'], ['email', '/email']]) {
        await out.goto(url).catch(() => {});
        await sleep(1500);
        shots.push(await R.shot(out.page, `${dark ? 'dark' : 'light'}-${name}`));
      }
      await out.close();
    }
    return `${shots.filter(Boolean).length} screenshots`;
  });

  // Last, because the older build connects on arrival: "Not now" on a code link connects
  // nobody and goes to Network. Dev and Agrim have never met.
  await step('link, signed in: "Not now" on "Connect with this person?" goes to Network and connects nobody', { needs: ['link-out', 's2'], who: [dev, agrim] }, async () => {
    await agrim.goto('/meet', { ready: () => agrim.seen('Scan') });
    await agrim.closePopups();
    const code = await readLiveCode(agrim, { minLeft: 30 });
    await dev.goto(`/c/${code.token}`);
    const outcome = await linkOutcome(dev, 'Agrim');
    await sleep(700);
    await R.shot(dev.page, `product-dev-link-agrim-${outcome}`);
    expect(outcome === 'confirm', `${outcome === 'connected' ? 'connected on arrival with no press (old behaviour)' : outcome} at ${dev.path()}`);
    const dlg = dev.page.getByRole('dialog').filter({ visible: true }).filter({ hasText: 'Connect with this person?' });
    await dev.tap(dlg.getByRole('button', { name: 'Not now', exact: true }), 'Not now');
    expect(await waitFor(async () => dev.path() === '/network', { timeout: 10000 }), `after "Not now" Dev is at ${dev.path()}`);
    await sleep(3000);
    expect(!(await metContact(dev, ids.agrim)) && !(await metContact(agrim, ids.dev)), 'a connection exists after "Not now"');
    expect(!(await agrim.seen("You're connected with Dev")), 'Agrim sees Connected');
    await R.shot(dev.page, 'product-dev-after-not-now');
  });

  // ── Delete account: Mira (new, used nowhere else) meets Sam, is introduced to Agrim, has a
  //    direct chat with Sam and a group chat with both, and a second device. She deletes her
  //    account from Your profile. Then: she is on Sign in, her second device ends there too,
  //    and Sam's and Agrim's screens drop her (within a minute with no reload, and at once
  //    after one). Last, because it removes a person the other steps would read.
  const mira = mk('Mira');
  everyone.push(mira);
  await mira.open();
  const miraGroupLine = `Hello both, Mira here. (${stamp})`;
  const miraDirectLine = `Hi Sam, thanks for the chat today. (${stamp})`;
  const onboardingPaths = ['/name', '/sentence', '/tags'];
  await step('delete account: Mira signs up and onboards (tag "ceramics")', { who: [mira], key: 'signup-mira' }, async () => {
    await signUpAndOnboard(mira, { sentence: 'I teach pottery and run a small ceramics studio.', want: ['ceramics'], drop: ['design', 'fundraising'] }, R);
    ids.mira = (await mira.session())?.userId;
    expect(ids.mira, 'no session after onboarding');
    return `id ${ids.mira}`;
  });
  await step('delete account: Mira scans Sam\'s code; both show Connected', { needs: ['signup-mira', 's1'], who: [mira, sam], key: 'mira-met' }, async () => {
    await scanCode(mira, sam, camFile);
    expect(await sam.waitSeen("You're connected with Mira", 20000), 'Sam never saw "You\'re connected with Mira"');
    await mira.closePopups();
    await sam.closePopups();
    await mira.goto('/network', { ready: () => mira.seen('All people') });
  });
  await step('delete account: Agrim asks Sam for "ceramics", Sam vouches for Mira, Mira accepts; she writes in the group chat', { needs: ['mira-met', 's2'], who: [agrim, sam, mira], key: 'mira-group' }, async () => {
    await askSam('ceramics');
    await freshInbox(sam, 'Agrim asks for an introduction');
    expect(await sam.waitSeen('Mira', 8000), 'Mira is not a candidate');
    await vouchFor(sam, 'Mira');
    const confirm = sam.page.getByRole('dialog').filter({ visible: true });
    await confirm.first().waitFor({ timeout: 8000 });
    state.miraVouchNote = await confirm.getByRole('textbox').first().inputValue().catch(() => '');
    await sam.tap(confirm.getByRole('button', { name: 'Vouch for Agrim', exact: true }), 'Vouch for Agrim');
    await freshInbox(mira, 'Sam vouches for Agrim');
    await mira.tap(mira.button('Accept'), 'Accept');
    expect(await waitFor(async () => mira.path().startsWith('/chat/'), { timeout: 15000 }), `no chat after Accept: ${mira.path()}`);
    state.miraGroup = mira.path().split('/')[2];
    await sendMessage(mira, miraGroupLine);
    await agrim.goto(`/chat/${state.miraGroup}`, { ready: () => agrim.seen(miraGroupLine) });
    return `group chat ${state.miraGroup}; Sam's note: "${state.miraVouchNote}"`;
  });
  await step('delete account: Mira and Sam have a direct chat', { needs: ['mira-met'], who: [mira, sam], key: 'mira-chat' }, async () => {
    await mira.goto(`/person/${ids.sam}`, { ready: () => mira.seen('Sam') });
    await mira.tap(mira.button('Message'), 'Message');
    expect(await waitFor(async () => mira.path().startsWith('/chat/'), { timeout: 10000 }), `Mira at ${mira.path()}`);
    state.miraSamChat = mira.path().split('/')[2];
    expect(state.miraSamChat !== state.miraGroup, 'opened the group chat, not a direct chat');
    await sendMessage(mira, miraDirectLine);
    await sam.goto(`/chat/${state.miraSamChat}`, { ready: () => sam.seen(miraDirectLine) });
  });
  const mira2 = new Person({ browser, name: 'Mira', email: mira.email, password, base, env, dark: true, label: 'mira-device2' });
  everyone.push(mira2);
  await mira2.open();
  await step('delete account: Mira signs in on a second device (dark)', { needs: ['signup-mira'], who: [mira2], key: 'mira-d2' }, async () => {
    await signIn(mira2);
    await mira2.goto('/network', { ready: () => mira2.seen('All people') });
    expect(await mira2.waitSeen('Sam', 10000), 'Sam missing on device 2');
  });
  await step('delete account: "Delete account" under "Sign out" and its confirm, light and dark (compare with 14-Tags, 62-TagsDark, 40-BlockConfirm)', { needs: ['signup-mira', 'mira-d2'], who: [mira, mira2] }, async () => {
    const notes = [];
    for (const p of [mira, mira2]) {
      const scheme = p.dark ? 'dark' : 'light';
      await p.goto('/profile', { ready: () => p.seen('Delete account') });
      await sleep(1200);
      const signOutBox = await p.text('Sign out').first().boundingBox();
      const deleteBox = await p.text('Delete account').first().boundingBox();
      expect(deleteBox.y > signOutBox.y, `"Delete account" is not under "Sign out" (${scheme})`);
      expect(Math.abs(deleteBox.x - signOutBox.x) <= 1, `labels not aligned (${scheme}): Sign out x ${signOutBox.x}, Delete account x ${deleteBox.x}`);
      await R.shot(p.page, `product-mira-profile-delete-row-${scheme}`);
      await p.tap(p.button('Delete account'), 'Delete account');
      expect(await p.waitSeen('Delete your account?', 5000), `no "Delete your account?" (${scheme})`);
      const dlg = p.page.getByRole('dialog').filter({ visible: true }).filter({ hasText: 'Delete your account?' });
      const words = (await dlg.first().innerText()).replace(/\s+/g, ' ');
      // Fixes F4: the handoff's words, which say "profile" (the handoff supplies them).
      const body = "Your profile, connections and chats are removed. This can't be undone.";
      expect(words.includes(body), `body: ${words}`);
      expect((await dlg.getByRole('button', { name: 'Delete account', exact: true }).count()) === 1, 'no "Delete account" button in the confirm');
      expect((await dlg.getByRole('button', { name: 'Cancel', exact: true }).count()) === 1, 'no "Cancel" in the confirm');
      const banned = /verified|trusted|secure|proves|friends|followers|profile|declined|rejected|expired/i.exec(words.replace(body, ''));
      expect(!banned, `banned word "${banned?.[0]}" in the confirm`);
      await sleep(700);
      await R.shot(p.page, `product-mira-delete-confirm-${scheme}`);
      await p.tap(dlg.getByRole('button', { name: 'Cancel', exact: true }), 'Cancel');
      expect(await waitFor(async () => (await p.dialogs()) === 0, { timeout: 5000 }), `the confirm stays open after Cancel (${scheme})`);
      notes.push(`${scheme}: label x ${deleteBox.x}`);
    }
    await mira2.goto('/network', { ready: () => mira2.seen('All people') });
    return notes.join('; ');
  });
  await step('delete account: offline, the confirm shows the offline line and stays open; nothing is queued', { needs: ['signup-mira'], who: [mira] }, async () => {
    await mira.goto('/profile', { ready: () => mira.seen('Delete account') });
    await mira.tap(mira.button('Delete account'), 'Delete account');
    const dlg = mira.page.getByRole('dialog').filter({ visible: true }).filter({ hasText: 'Delete your account?' });
    await dlg.first().waitFor({ timeout: 5000 });
    await mira.ctx.setOffline(true);
    try {
      await sleep(500);
      await mira.tap(dlg.getByRole('button', { name: 'Delete account', exact: true }), 'Delete account (offline)');
      expect(await mira.waitSeen("You're offline. Try again when you're back.", 8000), 'no offline line');
      expect((await dlg.count()) > 0, 'the confirm closed');
      await R.shot(mira.page, 'product-mira-delete-offline');
    } finally {
      await mira.ctx.setOffline(false);
    }
    await sleep(4000); // a queued call would run now
    const me = await mira.rpc('get_my_profile');
    expect(me.ok && me.body?.id === ids.mira, `after going back online the account is gone: ${me.status} ${asText(me.body).slice(0, 120)}`);
    await mira.tap(dlg.getByRole('button', { name: 'Cancel', exact: true }), 'Cancel');
  });
  await step('tap budget: Delete account (Mira, from Network: your face, Delete account, confirm); she lands on Sign in, never on onboarding', { needs: ['mira-group', 'mira-chat', 'mira-d2'], who: [mira, sam, agrim], key: 'mira-deleted' }, async () => {
    // Where the others are when it happens: Agrim in the group chat, Sam on Network (the
    // bloom), device 2 on Network.
    await agrim.goto(`/chat/${state.miraGroup}`, { ready: () => agrim.seen(miraGroupLine) });
    await sam.goto('/network', { ready: () => sam.seen('All people') });
    expect(await waitFor(async () => /\bMira\b/.test(await sam.bodyText()), { timeout: 8000 }), 'Mira is not on Sam\'s bloom before');
    if (mira2.path() !== '/network') await mira2.goto('/network', { ready: () => mira2.seen('All people') });
    await mira.goto('/network', { ready: () => mira.seen('All people') });
    const paths = new Set();
    let polling = true;
    const poller = (async () => {
      while (polling) {
        paths.add(mira.path());
        await sleep(40);
      }
    })();
    let taps = [];
    try {
      taps = await mira.measure('Delete account', async () => {
        await mira.tap(mira.button('Your profile'), 'your face');
        await waitFor(async () => mira.path() === '/profile', { timeout: 10000 });
        await mira.tap(mira.button('Delete account'), 'Delete account');
        const dlg = mira.page.getByRole('dialog').filter({ visible: true }).filter({ hasText: 'Delete your account?' });
        await dlg.first().waitFor({ timeout: 5000 });
        state.agrimReceivedAt = agrim.received.length;
        await mira.tap(dlg.getByRole('button', { name: 'Delete account', exact: true }), 'Delete account (confirm)');
        state.miraDeletedAt = Date.now();
      });
      expect(await waitFor(async () => mira.path() === '/sign-in', { timeout: 20000 }), `after deleting Mira is at ${mira.path()}`);
      expect(await mira.waitSeen('Continue with email', 10000), 'Sign in is not showing');
    } finally {
      polling = false;
      await poller;
    }
    addBudget('Delete account', 3, taps, 'Mira', 'from Network: your face, Delete account, Delete account');
    await R.shot(mira.page, 'product-mira-after-delete');
    const seenPaths = [...paths];
    expect(!seenPaths.some((p) => onboardingPaths.includes(p)), `onboarding showed on the way: ${seenPaths.join(' > ')}`);
    expect((await mira.session()) === null, 'a session is still stored on this device');
    const login = await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=password`, {
      method: 'POST',
      headers: { apikey: env.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: mira.email, password }),
    });
    expect(!login.ok, `her old password still signs in: ${login.status}`);
    // Before anything refetches: what the others' screens hold from before.
    state.cachedAfterDelete = {
      agrimGroupShowsHerLine: await agrim.seen(miraGroupLine),
      samBloomShowsHer: /\bMira\b/.test(await sam.bodyText()),
      device2: mira2.path(),
    };
    return `paths: ${seenPaths.join(' > ')}; sign-in with her old password: ${login.status}; right after: ${JSON.stringify(state.cachedAfterDelete)}`;
  });
  await step('delete account: with no reload, within 90 s: device 2 is on Sign in, Agrim\'s open group chat drops her, Sam\'s bloom drops her', { needs: ['mira-deleted'], who: [mira2, agrim, sam] }, async () => {
    const at = {};
    const since = () => Math.round((Date.now() - state.miraDeletedAt) / 1000);
    const agrimHeader = agrim.page.getByRole('button', { name: /^Sam, Intro by Sam, 2 people$/ }).filter({ visible: true });
    await waitFor(async () => {
      if (!at.device2 && mira2.path() === '/sign-in' && (await mira2.seen('Continue with email'))) at.device2 = since();
      if (!at.agrim && !(await agrim.seen(miraGroupLine)) && (await agrimHeader.count()) > 0) at.agrim = since();
      if (!at.sam && !/\bMira\b/.test(await sam.bodyText())) at.sam = since();
      return at.device2 && at.agrim && at.sam;
    }, { timeout: Math.max(1000, state.miraDeletedAt + 90000 - Date.now()), step: 500 });
    await R.shot(mira2.page, 'product-mira-device2-after-delete');
    await R.shot(agrim.page, 'product-agrim-group-after-mira-deleted');
    await R.shot(sam.page, 'product-sam-network-after-mira-deleted');
    expect(at.device2, `device 2 is at ${mira2.path()} ${since()} s after the deletion`);
    expect(at.agrim, `Agrim's open group chat: her line ${await agrim.seen(miraGroupLine) ? 'still shows' : 'gone'}, header button "Sam, Intro by Sam, 2 people" ${(await agrimHeader.count()) > 0}, ${since()} s after`);
    expect(at.sam, `Mira still on Sam's bloom ${since()} s after`);
    expect(!onboardingPaths.includes(mira2.path()), `device 2 shows onboarding (${mira2.path()})`);
    return `seconds after the deletion: device 2 on Sign in ${at.device2}, Agrim's chat ${at.agrim}, Sam's bloom ${at.sam}`;
  });
  await step('delete account: device 2 after a reload: Sign in, no session kept', { needs: ['mira-deleted'], who: [mira2] }, async () => {
    await mira2.goto('/', { ready: () => mira2.seen('Continue with email') });
    expect(mira2.path() === '/sign-in', `device 2 at ${mira2.path()}`);
    expect((await mira2.session()) === null, 'device 2 still stores a session');
  });
  await step('delete account: Sam after a reload: no Mira in All people, the bloom or Chats; her chat and page say they are not available', { needs: ['mira-deleted'], who: [sam] }, async () => {
    await sam.goto('/network/people', { ready: () => sam.seen('Agrim') });
    expect(await waitFor(async () => !(await sam.seen('Mira')), { timeout: 10000 }), 'Mira in Sam\'s All people');
    await R.shot(sam.page, 'product-sam-people-after-mira-deleted');
    await sam.goto('/inbox?segment=chats', { ready: () => sam.seen('Chats') });
    const miraRow = sam.page.getByRole('button', { name: /^Mira\b/ }).filter({ visible: true });
    expect(await waitFor(async () => (await miraRow.count()) === 0, { timeout: 10000 }), 'the direct chat with Mira is still in Sam\'s Chats');
    await R.shot(sam.page, 'product-sam-chats-after-mira-deleted');
    await sam.goto(`/chat/${state.miraSamChat}`);
    expect(await sam.waitSeen("This chat isn't available.", 10000), 'the old direct chat does not say "This chat isn\'t available."');
    expect(!(await sam.seen(miraDirectLine)), 'her message still shows');
    await R.shot(sam.page, 'product-sam-old-chat-after-mira-deleted');
    await sam.goto(`/person/${ids.mira}`);
    expect(await sam.waitSeen("This person isn't in your network.", 10000), 'her page does not say "This person isn\'t in your network."');
    await R.shot(sam.page, 'product-sam-mira-page-after-delete');
    await sam.goto(`/chat/${state.miraGroup}`, { ready: () => sam.seen('Intro by you, 2 people') });
    expect(!(await sam.seen(miraGroupLine)), 'her line still shows in Sam\'s group chat');
    expect(await sam.seen('Sam introduced you. Everyone here can see this chat.'), 'the intro line (naming Sam) is gone');
    await R.shot(sam.page, 'product-sam-group-after-mira-deleted');
    const net = await sam.rpc('get_network');
    const chats = await sam.rpc('get_chats');
    expect(Array.isArray(net.body) && !net.body.some((c) => c.id === ids.mira), 'Sam\'s get_network returns Mira');
    expect(Array.isArray(chats.body) && !chats.body.some((c) => c.id === state.miraSamChat), 'Sam\'s get_chats returns the direct chat');
  });
  await step('delete account: Agrim after a reload: the group chat goes on with Sam; no Mira in All people or Inbox; her intro page is not available; no id of hers received since', { needs: ['mira-deleted'], who: [agrim, sam] }, async () => {
    await agrim.goto(`/chat/${state.miraGroup}`, { ready: () => agrim.seen('Intro by Sam, 2 people') });
    expect(!(await agrim.seen(miraGroupLine)), 'her line still shows');
    expect(await agrim.seen('Sam introduced you. Everyone here can see this chat.'), 'the intro line is gone');
    const kept = state.miraVouchNote ? await agrim.seen(state.miraVouchNote) : null;
    const text = `Still here, Sam? (${stamp})`;
    await sendMessage(agrim, text);
    await sam.goto(`/chat/${state.miraGroup}`, { ready: () => sam.seen(text) });
    await R.shot(agrim.page, 'product-agrim-group-after-mira-deleted-reload');
    // Still a group chat: More (mute, report, leave) stays; the header opens "People in this
    // chat" (fixes F14), where Sam is the one row left, and his row opens him.
    expect((await agrim.button('More').count()) > 0, 'no "More" (mute, report, leave) in the group chat');
    await agrim.tap(agrim.page.getByRole('button', { name: /^Sam, Intro by Sam, 2 people$/ }), 'chat header');
    expect(await agrim.waitSeen('People in this chat', 5000), 'no "People in this chat" popup');
    const people = agrim.page.getByRole('dialog').filter({ visible: true }).filter({ hasText: 'People in this chat' });
    const rows = await people.getByRole('button').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') || b.innerText.trim()).filter((n) => n !== 'Close'));
    expect(rows.length === 1, `not exactly one person row: ${rows.join(' | ')}`);
    await agrim.tap(people.getByRole('button', { name: 'Sam. Met in person', exact: true }), 'Sam');
    expect(await waitFor(async () => agrim.path() === `/person/${ids.sam}`, { timeout: 10000 }), `the row opened ${agrim.path()}`);
    await agrim.goto('/network/people', { ready: () => agrim.seen('Sam') });
    expect(await waitFor(async () => !(await agrim.seen('Mira')), { timeout: 10000 }), 'Mira in Agrim\'s All people');
    await agrim.goto('/inbox?segment=requests', { ready: () => agrim.page.getByRole('tablist', { name: 'Inbox', exact: true }).count() });
    expect(await waitFor(async () => !/\bMira\b/.test(await agrim.bodyText()), { timeout: 10000 }), 'Mira named in Agrim\'s Inbox');
    await agrim.goto(`/intro/${ids.mira}`);
    expect(await agrim.waitSeen("This person isn't in your network.", 10000), 'her intro page does not say "This person isn\'t in your network."');
    await R.shot(agrim.page, 'product-agrim-mira-intro-after-delete');
    const after = agrim.received.slice(state.agrimReceivedAt);
    const hits = after.filter((r) => r.body.includes(ids.mira) || (r.kind === 'ws' && /"DELETE"/.test(r.body)));
    expect(hits.length === 0, hits.map((r) => `${r.kind} ${r.url.replace(env.supabaseUrl, '')}: ${r.body.slice(0, 160)}`).join(' | '));
    return `${after.length} responses and frames since; Sam's note (his own words) still shows: ${kept}`;
  });
  await step('delete account: the same email signs up again and starts clean (onboarding, a new id, no profile)', { needs: ['mira-deleted'], who: [mira] }, async () => {
    await mira.goto('/', { ready: () => mira.seen('Continue with email') });
    await mira.tap(mira.button('Continue with email'), 'Continue with email');
    await mira.waitSeen('Sign in with email');
    await mira.tap(mira.button('New here? Create an account'), 'Create an account');
    await mira.waitSeen('Create your account');
    await mira.fill('Email', mira.email);
    await mira.fill('Password', mira.password);
    await mira.tap(mira.button('Create account'), 'Create account');
    expect(await waitFor(async () => mira.path() === '/name', { timeout: 30000 }), `after Create account: ${mira.path()}`);
    const s = await mira.session();
    expect(s?.userId && s.userId !== ids.mira, `id ${s?.userId} (old ${ids.mira})`);
    const me = await mira.rpc('get_my_profile');
    expect(me.ok && me.body === null, `get_my_profile: ${me.status} ${asText(me.body).slice(0, 120)}`);
    return `new id ${s.userId}`;
  });
} catch (e) {
  if (e.message !== 'stop') R.record('run aborted', false, e.stack?.split('\n').slice(0, 3).join(' '));
} finally {
  // Tap budget table.
  for (const b of budget) {
    R.record(`tap budget: ${b.goal} (${b.who}, ${b.note})`, b.taps.length <= b.limit, `${b.taps.length} taps (limit ${b.limit}): ${b.taps.join(' > ')}`);
  }
  const pageErrors = everyone.flatMap((p) => p.logs.filter((l) => l.includes('pageerror')));
  R.record('no uncaught page errors in any browser', pageErrors.length === 0, pageErrors.slice(0, 5).join(' | '));
  const consoleErrors = everyone.flatMap((p) => p.logs.filter((l) => l.includes('console.error')));
  R.note(`console errors: ${consoleErrors.length}${consoleErrors.length ? `; first: ${consoleErrors.slice(0, 5).join(' | ')}` : ''}`);
  const ok = R.finish({ base, accounts: everyone.map((p) => p.email), ids, budget, logs: everyone.flatMap((p) => p.logs) });
  await browser.close().catch(() => {});
  process.exit(ok ? 0 : 1);
}
