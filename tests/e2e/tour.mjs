// The guided tour, in real browsers: the parts that show by themselves, and "Replay tour".
//
//   node tests/e2e/tour.mjs [--base=http://localhost:8081] [--out=<dir>] [--only=first|layout|touch|keys|motion|start]
//                           [--engines=chromium,webkit]
//
// first: Chromium 390x844. A new account signs up through the app: right after onboarding
//   Meet shows "1 of 2" with no Back, focus on the card, a dialog named by the title and
//   described by the sentence, the screens hidden from screen readers. Next goes to Scan, Back
//   goes back, and has Done and nothing to skip; a reload in the middle starts again at the first,
//   where Skip tour ends every part:
//   meshfolk.tourDone and tour_done_at are set, and nothing comes back after a reload or in a
//   second browser (a fresh sign-in). Replay tour in Settings (opened from Network) starts
//   on Meet and shows only what is there: four steps while nobody is met. Done ends it.
//   A second new account skips while mark_tour_done fails: the tour stays closed after a
//   reload (the device remembers) and the app sends it again once the call works.
//   (The search bar's part and the request's part: tests/e2e/joining.mjs.)
// layout: Chromium and WebKit, 320x568, 375x667, 390x844 and 1280x800, light and dark, and with
//   little room (844x390; 320x568 with the text at 150% and 200%; 390x844 at 200%), with
//   a connected account (Sam met Agrim; seeded) and the empty account from `first` (320x568
//   and 1280x800; four steps). A target is what it draws: its box and the box-shadow rings on it or
//   inside it (You's glow ring, the 1px glass ring). Replay, then at each step: the card is
//   inside the window, does not
//   touch its cut-out or its target, the cut-out is the target plus 8px (cut at the tab
//   bar), and never reaches over the tab bar. No target (an empty network): no cut-out,
//   the card centred.
// touch: Chromium and WebKit at 390x844, WebKit also at 320x568. Next moves on once, also where
//   the card lies over the cut-out. A tap on the scrim (over
//   the Inbox tab, over the title) does nothing; the element under it is the tour. At 320x568
//   step 1's card covers the tab bar (brief 11: Meet no longer scrolls for it), so that tap
//   goes to the scrim under the card, in the Inbox tab's column. Steps 1,
//   5 and 6 pass the tap to the target (its own click listener fires) and move on; steps 2,
//   3 and 4 take the tap and move on without Scan, Your profile or the search bar acting.
//   Done by tapping All people: the tour ends and All people opens.
// keys: Chromium and WebKit 390x844. Enter Next, Right Next, Left Back, Enter on Back is
//   Back, Tab and Shift+Tab stay in the card, `/` and Cmd+K do not open the search under
//   the scrim, Escape is Skip tour, and Done on the last step.
// motion: Chromium. The card glides between steps (250ms); with Reduce Motion it jumps.
// start: Chromium 390x844. The tour starts by itself only on what the server says. A done
//   account (seeded) whose stored cache says "not done", saved a moment before a reload (so
//   young that it would not be fetched again), on a slow network (the notifications read held
//   3 s: the realtime catch-up, which also fetches the profile, comes late): no tour after the
//   reload. A new account whose tour runs when another device finishes it (mark_tour_done
//   with its token): once the app fetches the profile again (back to the window, 31 s
//   later), the tour closes.
//
// Prints PASS or FAIL per check, saves screenshots into --out (default: a new folder in the
// OS temp folder), exits 1 if a check failed. Needs: the app at --base (`npm run web`), the
// local Supabase stack, Chromium and WebKit for tests/e2e. Seeds its own world (--connected).
// No camera: the tour never opens Scan. Accounts stay.
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium, webkit } from 'playwright';

import { parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { signIn, signUpAndOnboard, tourDoneAt } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const stamp = Date.now().toString(36);
const out = path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-tour-${stamp}`)));
const only = args.only ? String(args.only).split(',') : null;
const runs = (part) => !only || only.includes(part);
const engineNames = String(args.engines ?? 'chromium,webkit').split(',');
const env = readEnv();
const PASSWORD = 'meshfolk-dev';
mkdirSync(out, { recursive: true });

/** A replay for someone who has met people, in order. */
const STEPS = [
  { path: '/meet', title: 'Your code', sentence: "Any phone's camera reads it, so they don't need the app. It changes every minute.", target: ['tour-meet-qr'] },
  { path: '/meet', title: 'Scan theirs', sentence: 'One scan connects you both.', target: ['tour-meet-scan'] },
  { path: '/network', title: 'Your people', sentence: 'The people you meet appear here. Tap your own face for your page and settings.', target: ['network-me'] },
  { path: '/network', title: 'Ask for help', sentence: "Say what you need. You'll see who can help, or who may know someone.", target: ['network-search-bar'] },
  { path: '/inbox', title: 'Chats and requests', sentence: 'Introductions and messages land here.', target: ['tour-inbox-segments'] },
  { path: '/network', title: "Everyone you've met", sentence: 'Find anyone in one list.', target: ['network-all-people'] },
];
/** What shows by itself on Meet. */
const ON_MEET = STEPS.slice(0, 2);
/** A replay while nobody is met: no search bar and no list to point at. */
const EMPTY = [STEPS[0], STEPS[1], STEPS[2], STEPS[4]];
const SETTLE = 700; // glide 250ms + a measure (120ms) + margin

let failed = 0;
function check(where, name, ok, detail = '') {
  if (!ok) failed += 1;
  console.log(`${where.padEnd(34)} ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  return ok;
}

const world = `tour${stamp.slice(-6)}`;
execSync(`npm --prefix tests/backend run seed -- --world=${world} --connected`, { cwd: repoRoot, stdio: 'pipe' });
console.log(`world ${world} seeded (--connected); out ${out}`);

const engines = { chromium, webkit };
const browsers = {};
async function browserFor(name) {
  browsers[name] ??= await engines[name].launch();
  return browsers[name];
}

/** A person in a context of its own; viewport and scheme set after open. */
async function person(engine, { name, email, width = 390, height = 844, scheme = 'light', reducedMotion, steps = STEPS } = {}) {
  const browser = await browserFor(engine);
  const p = new Person({ browser, name, email, password: PASSWORD, base, env, dark: scheme === 'dark' });
  p.ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, ...(reducedMotion ? { reducedMotion } : {}) });
  p.page = await p.ctx.newPage();
  p.page.setDefaultTimeout(15000);
  p.errors = [];
  // The steps this person is walked through now.
  p.steps = steps;
  p.page.on('pageerror', (e) => p.errors.push(e.message));
  return p;
}

/** Everything about the tour on screen, read from the page. */
function tourState(page, targetIds = []) {
  return page.evaluate((ids) => {
    const rect = (el) => {
      if (!el) return null;
      const b = el.getBoundingClientRect();
      return { x: b.x, y: b.y, w: b.width, h: b.height };
    };
    // A box-shadow ring (no offset, no blur, not inset) draws outside the element's box: the
    // largest spread of an element's rings.
    const ringOf = (el) => {
      let ring = 0;
      for (const shadow of getComputedStyle(el).boxShadow.split(/,(?![^(]*\))/)) {
        if (shadow.includes('inset')) continue;
        const n = (shadow.replace(/rgba?\([^)]*\)/g, '').match(/-?\d+(\.\d+)?px/g) ?? []).map(parseFloat);
        if (n.length === 4 && n[0] === 0 && n[1] === 0 && n[2] === 0) ring = Math.max(ring, n[3]);
      }
      return ring;
    };
    // What a target draws: its box, the box of every ring on it or inside it (the glass
    // ring), and the box of the static glow container inside it (round
    // You it reaches outside the face; its rotating children change box, so only it is measured).
    const drawnRect = (el) => {
      if (!el) return null;
      const b = rect(el);
      let x0 = b.x;
      let y0 = b.y;
      let x1 = b.x + b.w;
      let y1 = b.y + b.h;
      for (const e of [el, ...el.querySelectorAll('*')]) {
        const ring = ringOf(e);
        if (!ring || e.getClientRects().length === 0) continue;
        const r = rect(e);
        x0 = Math.min(x0, r.x - ring);
        y0 = Math.min(y0, r.y - ring);
        x1 = Math.max(x1, r.x + r.w + ring);
        y1 = Math.max(y1, r.y + r.h + ring);
      }
      for (const e of el.querySelectorAll('[data-testid="network-me-glow"]')) {
        if (e.getClientRects().length === 0) continue;
        const r = rect(e);
        x0 = Math.min(x0, r.x);
        y0 = Math.min(y0, r.y);
        x1 = Math.max(x1, r.x + r.w);
        y1 = Math.max(y1, r.y + r.h);
      }
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    };
    const drawn = (id) => [...document.querySelectorAll(`[data-testid="${id}"]`)].find((e) => e.getClientRects().length > 0) ?? null;
    const card = drawn('tour-card');
    const tour = drawn('tour');
    const d = tour?.querySelector('path')?.getAttribute('d') ?? '';
    // M0 0H w V h H0Z M x+r y H x+w-r A r r 0 0 1 x+w y+r V .. A r r 0 0 1 x+w-r y+h H .. A r r 0 0 1 x y+h-r ..
    let hole = null;
    const sub = d.split('Z')[1];
    if (sub) {
      const n = sub.match(/-?\d+(\.\d+)?/g).map(Number);
      const svgBox = tour.querySelector('svg').getBoundingClientRect();
      // n: [x+r, y, x+w-r, r, r, 0, 0, 1, x+w, y+r, y+h-r, r, r, 0, 0, 1, x+w-r, y+h, x+r, r, r, 0, 0, 1, x, y+h-r, ...]
      hole = { x: n[24] + svgBox.x, y: n[1] + svgBox.y, w: n[8] - n[24], h: n[17] - n[1] };
    }
    const target = ids.map(drawn).find(Boolean) ?? null;
    const tabs = [...document.querySelectorAll('[role="tablist"][aria-label="Tabs"]')].find((e) => e.getClientRects().length);
    const lines = card ? card.innerText.split('\n').map((l) => l.trim()).filter(Boolean) : [];
    const active = document.activeElement;
    const sentenceId = card?.getAttribute('aria-describedby');
    return {
      path: location.pathname,
      showing: Boolean(card),
      // With large text in little room the count comes after the sentence (TourCard).
      count: lines.find((l) => /^\d of \d$/.test(l)) ?? null,
      title: card?.getAttribute('aria-label') ?? null,
      sentence: document.getElementById(card?.getAttribute('aria-describedby'))?.innerText ?? null,
      // Its last button whole inside the card, not over its edge.
      footInside: Boolean(card) && [...card.querySelectorAll('button, [role="button"]')].at(-1).getBoundingClientRect().bottom <= card.getBoundingClientRect().bottom,
      buttons: card ? [...card.querySelectorAll('button, [role="button"]')].map((b) => b.innerText.trim()) : [],
      card: rect(card),
      hole,
      target: drawnRect(target),
      targetId: target?.getAttribute('data-testid') ?? null,
      tabBar: rect(tabs),
      scrim: rect(tour?.querySelector('svg')),
      focusInCard: Boolean(card && card.contains(active)),
      focusOnCard: Boolean(card && active === card),
      dialog: card ? { role: card.getAttribute('role'), modal: card.getAttribute('aria-modal'), label: card.getAttribute('aria-label'), described: sentenceId ? document.getElementById(sentenceId)?.innerText : null } : null,
      stageHidden: [...document.querySelectorAll('[aria-hidden="true"]')].some((e) => e.querySelector('[data-testid="tour-meet-qr"], [data-testid="network-search-bar"], [data-testid="network-me"], [data-testid="tour-inbox-segments"]')),
      viewport: { w: innerWidth, h: innerHeight },
    };
  }, targetIds);
}

const overlap = (a, b) => Boolean(a && b) && a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;
const within = (a, v) => a.x >= -0.5 && a.y >= -0.5 && a.x + a.w <= v.w + 0.5 && a.y + a.h <= v.h + 0.5;
const r0 = (r) => (r ? `${Math.round(r.x)},${Math.round(r.y)} ${Math.round(r.w)}x${Math.round(r.h)}` : 'none');

async function waitStep(p, n, timeout = 8000) {
  return waitFor(async () => {
    const s = await tourState(p.page);
    return s.count === `${n} of ${p.steps.length}` && s.path === p.steps[n - 1].path ? s : null;
  }, { timeout, step: 100 });
}
const cardButton = (p, name) => p.page.locator('[data-testid="tour-card"]').getByRole('button', { name, exact: true });
const localDone = (p) => p.page.evaluate(() => localStorage.getItem('meshfolk.tourDone'));

/** Settings, Replay tour: back to the tabs at step 1. */
async function replay(p, { fromNetwork = false } = {}) {
  if (fromNetwork) {
    await p.goto('/network', { ready: () => p.page.getByRole('tablist').count() });
    await p.page.getByRole('button', { name: 'Your profile', exact: true }).filter({ visible: true }).first().click();
    await p.page.getByRole('button', { name: /^Settings/ }).filter({ visible: true }).click();
    await waitFor(async () => p.path() === '/settings', { timeout: 8000 });
  } else {
    await p.goto('/settings', { ready: () => p.seen('Replay tour') });
  }
  await p.page.getByRole('button', { name: 'Replay tour', exact: true }).filter({ visible: true }).click();
  return waitStep(p, 1);
}

/** Next until step n (from the step on screen). */
async function nextTo(p, n) {
  for (;;) {
    const s = await tourState(p.page);
    const at = Number(s.count?.split(' ')[0]);
    if (at === n) return waitStep(p, n);
    if (!at || at > n) return null;
    await cardButton(p, 'Next').click();
    await waitStep(p, at + 1);
  }
}

const accounts = {};

// ── first ─────────────────────────────────────────────────────────────────────────────────
async function first() {
  const where = 'first chromium 390x844';
  const ok = (name, cond, detail) => check(where, name, cond, detail);
  const email = `r09${stamp}.nia@meshfolk.test`;
  const p = await person('chromium', { name: 'Nia', email, steps: ON_MEET });
  accounts.newcomer = email;
  try {
    await signUpAndOnboard(p, { sentence: 'I fix bikes and teach people to ride them.' }, { shot: async () => {} }, { keepTour: true });
    const onMeet = Date.now();
    const s1 = await waitStep(p, 1, 10000);
    // It waits HINT_AFTER_MS (700) on Meet first, then fades in.
    const after = Date.now() - onMeet;
    ok('right after onboarding Meet shows step 1 (within 3 s)', Boolean(s1) && after < 3000, s1 ? `${s1.count} ${s1.title}, ${after} ms after Meet opened` : JSON.stringify(await tourState(p.page)));
    if (!s1) return;
    await p.page.screenshot({ path: path.join(out, 'first-step1.png') });
    ok('step 1 has Skip tour and Next, no Back', JSON.stringify(s1.buttons) === JSON.stringify(['Skip tour', 'Next']), s1.buttons.join(', '));
    ok('focus is on the card', s1.focusOnCard);
    ok('the card is a modal dialog named by the title, described by the sentence', s1.dialog?.role === 'dialog' && s1.dialog.modal === 'true' && s1.dialog.label === 'Your code' && s1.dialog.described === STEPS[0].sentence, JSON.stringify(s1.dialog));
    ok('the screens under the tour are hidden from screen readers', s1.stageHidden);

    const seen = [];
    for (let n = 1; n <= 2; n += 1) {
      const s = await waitStep(p, n);
      const want = ON_MEET[n - 1];
      seen.push(s ? `${s.count}:${s.path}` : `step ${n} missing`);
      ok(`step ${n}: ${want.path}, "${want.title}", the sentence word for word`, Boolean(s) && s.title === want.title && s.sentence === want.sentence, s ? `${s.count} ${s.path} ${s.title} / ${s.sentence}` : 'not shown');
      if (!s) return;
      if (n === 2) {
        await cardButton(p, 'Back').click();
        ok('Back on step 2 goes to step 1', Boolean(await waitStep(p, 1)));
        await cardButton(p, 'Next').click();
        await waitStep(p, 2);
      }
      if (n < 2) {
        ok(`step ${n} focus on the card again`, (await tourState(p.page)).focusOnCard);
        await cardButton(p, 'Next').click();
      } else {
        ok('step 2, the last, has Back and Done, and nothing to skip', JSON.stringify(s.buttons) === JSON.stringify(['Back', 'Done']), s.buttons.join(', '));
      }
    }
    ok('two steps, both on Meet', seen.join(' ') === '1 of 2:/meet 2 of 2:/meet', seen.join(' '));

    // An app closed mid-tour starts again at step 1.
    await sleep(1500);
    await p.page.reload({ waitUntil: 'domcontentloaded' });
    const again = await waitStep(p, 1, 15000);
    ok('a reload mid-tour starts it again at step 1', Boolean(again), again ? again.path : JSON.stringify(await tourState(p.page)));

    await cardButton(p, 'Skip tour').click();
    ok('Skip tour ends the tour', await waitFor(async () => !(await tourState(p.page)).showing, { timeout: 5000 }));
    const session = await p.session();
    const kept = JSON.parse((await localDone(p)) ?? 'null');
    ok('meshfolk.tourDone holds this account and every part', kept?.userId === session.userId && kept.seen.join() === 'meet,search,request', JSON.stringify(kept));
    const at = await waitFor(() => tourDoneAt(p), { timeout: 8000 });
    ok('profiles.tour_done_at is set', Boolean(at), String(at));

    await sleep(1500);
    for (const route of ['/meet', '/network', '/inbox']) {
      await p.goto(route, { ready: () => p.page.getByRole('tablist').count() });
      await sleep(2500);
      ok(`after a reload on ${route}: no tour`, !(await tourState(p.page)).showing);
    }

    const other = await person('chromium', { name: 'Nia', email });
    try {
      await signIn(other);
      await waitFor(async () => ['/network', '/meet', '/inbox'].includes(other.path()), { timeout: 20000 });
      await sleep(3000);
      const there = await tourState(other.page);
      await other.goto('/meet', { ready: () => other.page.getByRole('tablist').count() });
      await sleep(2500);
      ok('a second browser (fresh sign-in): no tour', !there.showing && !(await tourState(other.page)).showing, `landed on ${there.path}`);
    } finally {
      await other.ctx.close();
    }

    p.steps = EMPTY;
    const r = await replay(p, { fromNetwork: true });
    ok('Replay tour (Settings, from Network) starts at step 1 on Meet', Boolean(r), r ? `${r.count} ${r.path}` : JSON.stringify(await tourState(p.page)));
    ok('with nobody met the replay has four steps', Boolean(await nextTo(p, 4)));
    await cardButton(p, 'Done').click();
    ok('Done ends the replay', await waitFor(async () => !(await tourState(p.page)).showing, { timeout: 5000 }));
    await sleep(1500);
    await p.goto('/meet', { ready: () => p.page.getByRole('tablist').count() });
    await sleep(2500);
    ok('after the replay and a reload: no tour', !(await tourState(p.page)).showing);
    ok('no page errors', p.errors.length === 0, p.errors.join(' | ').slice(0, 300));
  } finally {
    await p.ctx.close();
  }

  // Skip while mark_tour_done fails: the device remembers; the app sends it again later.
  const q = await person('chromium', { name: 'Ola', email: `r09${stamp}.ola@meshfolk.test`, steps: ON_MEET });
  try {
    await signUpAndOnboard(q, { sentence: 'I bake bread and teach sourdough classes.' }, { shot: async () => {} }, { keepTour: true });
    ok('second account: step 1 after onboarding', Boolean(await waitStep(q, 1, 10000)));
    let blocked = 0;
    await q.page.route('**/rest/v1/rpc/mark_tour_done', (route) => {
      blocked += 1;
      return route.abort();
    });
    await cardButton(q, 'Skip tour').click();
    await waitFor(async () => !(await tourState(q.page)).showing, { timeout: 5000 });
    await sleep(2000);
    ok('mark_tour_done failed (blocked) and tour_done_at is still null', blocked > 0 && (await tourDoneAt(q)) === null, `blocked ${blocked}`);
    await q.page.reload({ waitUntil: 'domcontentloaded' });
    await waitFor(async () => q.page.getByRole('tablist').count(), { timeout: 20000 });
    await sleep(3000);
    ok('after a reload with the call still failing: no tour (meshfolk.tourDone)', !(await tourState(q.page)).showing);
    await q.page.unroute('**/rest/v1/rpc/mark_tour_done');
    await q.page.reload({ waitUntil: 'domcontentloaded' });
    const at = await waitFor(() => tourDoneAt(q), { timeout: 15000 });
    ok('once the call works the app sends it again: tour_done_at set', Boolean(at), String(at));
  } finally {
    await q.ctx.close();
  }
}

// ── layout ────────────────────────────────────────────────────────────────────────────────
async function layoutRun(engine, width, height, scheme, who, { text = 100 } = {}) {
  const size = `${width}x${height}${text === 100 ? '' : `-text${text}`}`;
  const where = `layout ${engine} ${size} ${scheme} ${who === 'agrim' ? 'met' : 'empty'}`;
  const ok = (name, cond, detail) => check(where, name, cond, detail);
  const email = who === 'agrim' ? `${world}.agrim@meshfolk.test` : accounts.newcomer;
  if (!email) return ok('needs the account from `first`', false);
  const p = await person(engine, { name: who, email, width, height, scheme, steps: who === 'agrim' ? STEPS : EMPTY });
  if (text !== 100) {
    await p.ctx.addInitScript((px) => {
      const put = () => document.documentElement && (document.documentElement.style.fontSize = px);
      if (!put()) new MutationObserver((_, o) => put() && o.disconnect()).observe(document, { childList: true });
    }, `${(16 * text) / 100}px`);
  }
  try {
    await signIn(p);
    // From Network, as people go: the tour knows by then that nobody is met.
    const s1 = await replay(p, { fromNetwork: who !== 'agrim' });
    if (!ok('Replay tour opens step 1', Boolean(s1))) return;
    for (let n = 1; n <= p.steps.length; n += 1) {
      if (n > 1) await cardButton(p, 'Next').click();
      if (!(await waitStep(p, n))) {
        ok(`step ${n} shows`, false, JSON.stringify(await tourState(p.page)).slice(0, 300));
        return;
      }
      await sleep(SETTLE);
      let s = await tourState(p.page, p.steps[n - 1].target);
      // No target on this screen: the last cut-out stays 400ms, then closes.
      if (!s.target) s = (await waitFor(async () => { const t = await tourState(p.page, p.steps[n - 1].target); return t.hole ? null : t; }, { timeout: 2500, step: 100 })) || s;
      await p.page.screenshot({ path: path.join(out, `layout-${engine}-${size}-${scheme}-${who}-step${n}.png`) });
      const v = s.viewport;
      const facts = `card ${r0(s.card)}, hole ${r0(s.hole)}, target ${s.targetId ?? '-'} ${r0(s.target)}, tab bar ${r0(s.tabBar)}`;
      const inWindow = within(s.card, v) && s.footInside;
      if (s.target && s.hole) {
        const pad = { x: s.target.x - 8, y: s.target.y - 8, w: s.target.w + 16, h: s.target.h + 16 };
        const tabTop = s.tabBar?.y ?? v.h;
        // Half a pixel: a ring left out (glass: 1px) fails.
        const holeOk =
          Math.abs(s.hole.x - pad.x) <= 0.5 && Math.abs(s.hole.w - pad.w) <= 0.5 &&
          Math.abs(s.hole.y - Math.max(pad.y, 0)) <= 0.5 && Math.abs(s.hole.y + s.hole.h - Math.min(pad.y + pad.h, tabTop)) <= 0.5;
        ok(
          `step ${n}: card in the window, off its target and its cut-out; cut-out = target + 8, not over the tab bar`,
          inWindow && !overlap(s.card, s.target) && !overlap(s.card, s.hole) && holeOk && s.hole.y + s.hole.h <= tabTop + 0.5,
          facts,
        );
      } else if (!s.target && !s.hole) {
        const centred = Math.abs(s.card.y + s.card.h / 2 - v.h / 2) <= 2;
        ok(`step ${n}: no target here, no cut-out, the card centred`, inWindow && centred, facts);
      } else {
        ok(`step ${n}: a target has its cut-out`, false, facts);
      }
    }
    await cardButton(p, 'Done').click();
    ok('Done closes it; no page errors', (await waitFor(async () => !(await tourState(p.page)).showing, { timeout: 5000 })) && p.errors.length === 0, p.errors.join(' | ').slice(0, 200));
  } finally {
    await p.ctx.close();
  }
}

// ── touch ─────────────────────────────────────────────────────────────────────────────────
/**
 * Click at the centre of the element with this testID, after a click listener is put on it
 * (or on `listenOn`, an element around it). Returns whether that element saw the click.
 * The Meet code: the tour measures LiveCode's held square (tour-meet-qr), and QRFrame lies
 * over it as a sibling, so the click lands in QRFrame; brief 05's wrapper holds both.
 */
async function tapThrough(p, testId, { listenOn = testId } = {}) {
  const box = await p.page.evaluate(({ id, on }) => {
    const vis = (tid) => [...document.querySelectorAll(`[data-testid="${tid}"]`)].find((e) => e.getClientRects().length);
    const el = vis(id);
    const listener = vis(on);
    if (!el || !listener) return null;
    window.__tourHit = false;
    listener.addEventListener('click', () => { window.__tourHit = true; }, { capture: true, once: true });
    const b = el.getBoundingClientRect();
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }, { id: testId, on: listenOn });
  if (!box) return { found: false };
  const under = await p.page.evaluate(({ x, y }) => {
    const el = document.elementFromPoint(x, y);
    return { tour: Boolean(el?.closest('[data-testid="tour"]')), catcher: Boolean(el?.closest('[data-testid="tour-catcher"]')) };
  }, box);
  await p.page.mouse.click(box.x, box.y);
  await sleep(300);
  return { found: true, hit: await p.page.evaluate(() => window.__tourHit), ...under };
}

async function touchRun(engine, width, height) {
  const where = `touch ${engine} ${width}x${height}`;
  const ok = (name, cond, detail) => check(where, name, cond, detail);
  const p = await person(engine, { name: 'Agrim', email: `${world}.agrim@meshfolk.test`, width, height });
  const paths = [];
  try {
    await signIn(p);
    // Sam takes his place on the map first; "Sam, met today" would lie over the button of step 6.
    await p.goto('/network', { ready: () => p.page.getByRole('tablist').count() });
    await waitFor(() => p.seen('Sam, met today'), { timeout: 6000 });
    await waitFor(async () => !(await p.seen('Sam, met today')), { timeout: 15000 });
    if (!ok('Replay tour opens step 1', Boolean(await replay(p)))) return;
    await sleep(SETTLE);
    p.page.on('framenavigated', (f) => { if (f === p.page.mainFrame()) paths.push(new URL(f.url()).pathname); });
    const pathPoll = setInterval(() => paths.push(p.path()), 50);

    // The scrim takes taps and does nothing: over the Inbox tab, and over the title.
    const inbox = await p.page.getByRole('tab', { name: /^Inbox/ }).filter({ visible: true }).boundingBox();
    const card = await p.page.locator('[data-testid="tour-card"]').boundingBox();
    const tabX = inbox.x + inbox.width / 2;
    const onCard = (y) => card && tabX >= card.x && tabX <= card.x + card.width && y >= card.y && y <= card.y + card.height;
    const tabPoint = onCard(inbox.y + inbox.height / 2)
      ? { what: 'the Inbox tab\'s column, under the card (it covers the tab bar)', x: tabX, y: (card.y + card.height + height) / 2 }
      : { what: 'the Inbox tab', x: tabX, y: inbox.y + inbox.height / 2 };
    const points = [tabPoint, { what: 'the title', x: 40, y: 40 }];
    for (const pt of points) {
      const under = await p.page.evaluate(({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest('[data-testid="tour"]')), pt);
      await p.page.mouse.click(pt.x, pt.y);
      await sleep(500);
      const s = await tourState(p.page);
      ok(`a tap on the scrim over ${pt.what} does nothing`, under && s.count === '1 of 6' && s.path === '/meet', `under the point: ${under ? 'the tour' : 'not the tour'}; ${s.count} ${s.path}`);
    }

    // The card can lie over the cut-out (large text, its first moment): a tap on Next there is one step.
    await p.page.evaluate(() => {
      const hole = document.querySelector('[data-testid="tour-meet-qr"]').getBoundingClientRect();
      const next = [...document.querySelectorAll('[data-testid="tour-card"] [role="button"], [data-testid="tour-card"] button')].find((b) => /Next/.test(b.textContent));
      next.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, detail: 1, clientX: hole.x + hole.width / 2, clientY: hole.y + hole.height / 2 }));
    });
    await sleep(SETTLE);
    const once = await tourState(p.page);
    ok('step 1: Next pressed where the card covers the cut-out moves on once', once.count === '2 of 6', once.count);
    await p.page.locator('[data-testid="tour-card"]').getByRole('button', { name: 'Back' }).click();
    await waitStep(p, 1);
    await sleep(SETTLE);

    const pass1 = await tapThrough(p, 'tour-meet-qr', { listenOn: 'tour-meet-code' });
    ok('step 1 (pass): the code gets the tap, and the tour moves on', pass1.hit && !pass1.tour && Boolean(await waitStep(p, 2)), JSON.stringify(pass1));
    await sleep(SETTLE);
    const catch2 = await tapThrough(p, 'tour-meet-scan');
    const s3 = await waitStep(p, 3);
    ok('step 2 (catch): a tap on Scan moves on; Scan does not open', catch2.catcher && !catch2.hit && Boolean(s3) && !paths.includes('/meet/scan'), JSON.stringify(catch2));
    await sleep(SETTLE);
    const catch3 = await tapThrough(p, 'network-me');
    const s4 = await waitStep(p, 4);
    ok('step 3 (catch): a tap on your face moves on; Your profile does not open', catch3.catcher && !catch3.hit && Boolean(s4) && !paths.includes('/profile'), JSON.stringify(catch3));
    await sleep(SETTLE);
    const focusedSearch = p.page.evaluate(() => {
      window.__searchFocus = false;
      document.querySelector('[data-testid="network-search-bar"] input, [data-testid="network-search-bar"] textarea')?.addEventListener('focus', () => { window.__searchFocus = true; }, { once: true });
    });
    await focusedSearch;
    const catch4 = await tapThrough(p, 'network-search-bar');
    const s5 = await waitStep(p, 5);
    const searchFocus = await p.page.evaluate(() => window.__searchFocus);
    ok('step 4 (catch): a tap on the search bar moves on; the bar does not open', catch4.catcher && !catch4.hit && Boolean(s5) && !searchFocus, JSON.stringify({ ...catch4, searchFocus }));
    await sleep(SETTLE);
    const pass5 = await tapThrough(p, 'tour-inbox-segments');
    ok('step 5 (pass): the segments get the tap, and the tour moves on', pass5.hit && !pass5.tour && Boolean(await waitStep(p, 6)), JSON.stringify(pass5));
    await sleep(SETTLE);
    const pass6 = await tapThrough(p, 'network-all-people');
    const ended = await waitFor(async () => !(await tourState(p.page)).showing, { timeout: 5000 });
    const people = await waitFor(async () => p.path() === '/network/people', { timeout: 5000 });
    ok('step 6 (pass): a tap on All people ends the tour and opens All people', pass6.hit && ended && people, `${JSON.stringify(pass6)} at ${p.path()}`);
    clearInterval(pathPoll);
    ok('no page errors', p.errors.length === 0, p.errors.join(' | ').slice(0, 200));
  } finally {
    await p.ctx.close();
  }
}

// ── keys ──────────────────────────────────────────────────────────────────────────────────
async function keysRun(engine) {
  const where = `keys ${engine} 390x844`;
  const ok = (name, cond, detail) => check(where, name, cond, detail);
  const p = await person(engine, { name: 'Agrim', email: `${world}.agrim@meshfolk.test` });
  const key = async (k, wait = 400) => {
    await p.page.keyboard.press(k);
    await sleep(wait);
    return tourState(p.page);
  };
  try {
    await signIn(p);
    const s1 = await replay(p);
    if (!ok('Replay tour opens step 1 with focus on the card', Boolean(s1) && s1.focusOnCard, JSON.stringify(s1?.focusOnCard))) return;
    await sleep(SETTLE);
    ok('Enter: Next', (await key('Enter')).count === '2 of 6');
    ok('Right: Next (to Network)', Boolean(await key('ArrowRight', 100)) && Boolean(await waitStep(p, 3)));
    await sleep(SETTLE);
    const slash = await key('/');
    const searchFocused = await p.page.evaluate(() => Boolean(document.activeElement?.closest('[data-testid="network-search-bar"]')));
    ok('`/` does not open the search under the scrim', slash.count === '3 of 6' && slash.focusInCard && !searchFocused);
    const cmdK = await key(engine === 'webkit' ? 'Meta+k' : 'Control+k');
    ok('Cmd+K or Ctrl+K does not open the search', cmdK.count === '3 of 6' && cmdK.focusInCard);
    ok('Left: Back (to Meet)', Boolean(await key('ArrowLeft', 100)) && Boolean(await waitStep(p, 2)));
    await sleep(SETTLE);
    let inside = true;
    const visited = [];
    for (let i = 0; i < 6; i += 1) {
      const s = await key('Tab', 80);
      inside &&= s.focusInCard;
      visited.push(await p.page.evaluate(() => document.activeElement?.innerText?.trim() || document.activeElement?.getAttribute('data-testid') || document.activeElement?.tagName));
    }
    for (let i = 0; i < 3; i += 1) inside &&= (await key('Shift+Tab', 80)).focusInCard;
    ok('Tab and Shift+Tab stay in the card', inside, visited.join(' > '));
    // Tab to Back, then Enter presses Back (not Next).
    for (let i = 0; i < 6; i += 1) {
      const label = await p.page.evaluate(() => document.activeElement?.innerText?.trim());
      if (label === 'Back') break;
      await key('Tab', 80);
    }
    const onBack = await p.page.evaluate(() => document.activeElement?.innerText?.trim());
    await key('Enter', 100);
    ok('Enter on Back is Back', onBack === 'Back' && Boolean(await waitStep(p, 1)), `focus was on ${onBack}`);
    await sleep(SETTLE);
    const esc = await key('Escape', 600);
    ok('Escape: Skip tour', !esc.showing);
    await replay(p);
    const last = await nextTo(p, STEPS.length);
    ok('the last step has nothing to skip', JSON.stringify(last?.buttons) === JSON.stringify(['Back', 'Done']), last?.buttons.join(', '));
    ok('Escape there: Done', !(await key('Escape', 600)).showing);
    ok('no page errors', p.errors.length === 0, p.errors.join(' | ').slice(0, 200));
  } finally {
    await p.ctx.close();
  }
}

// ── motion ────────────────────────────────────────────────────────────────────────────────
async function motionRun(reduce) {
  const where = `motion chromium ${reduce ? 'reduce' : 'no-preference'}`;
  const ok = (name, cond, detail) => check(where, name, cond, detail);
  const p = await person('chromium', { name: 'Agrim', email: `${world}.agrim@meshfolk.test`, reducedMotion: reduce ? 'reduce' : 'no-preference' });
  try {
    await signIn(p);
    if (!(await replay(p))) return ok('Replay tour opens step 1', false);
    await sleep(SETTLE);
    // Step 1 to 2 on Meet: the card moves from below the code to below or above Scan.
    const before = (await tourState(p.page)).card;
    const tops = await p.page.evaluate(async () => {
      const card = () => document.querySelector('[data-testid="tour-card"]').getBoundingClientRect().y;
      const next = [...document.querySelectorAll('[data-testid="tour-card"] [role="button"], [data-testid="tour-card"] button')].find((b) => b.innerText.trim() === 'Next');
      next.click();
      const seen = [];
      const t0 = performance.now();
      while (performance.now() - t0 < 600) {
        await new Promise((r) => requestAnimationFrame(r));
        seen.push([Math.round(performance.now() - t0), Math.round(card())]);
      }
      return seen;
    });
    const last = tops[tops.length - 1][1];
    const moved = Math.abs(last - before.y) > 4;
    const middle = tops.filter(([t, y]) => t > 40 && t < 200 && Math.abs(y - before.y) > 2 && Math.abs(y - last) > 2);
    if (reduce) ok('Reduce Motion: the card jumps (no frame between the two places)', moved && middle.length === 0, `from ${Math.round(before.y)} to ${last}; frames between: ${middle.length}`);
    else ok('the card glides to the next place (frames between, done by 300ms)', moved && middle.length > 2 && tops.filter(([t]) => t > 320).every(([, y]) => Math.abs(y - last) <= 1), `from ${Math.round(before.y)} to ${last}; frames between: ${middle.length}`);
  } finally {
    await p.ctx.close();
  }
}

// ── start ─────────────────────────────────────────────────────────────────────────────────
async function startRun() {
  const where = 'start chromium 390x844';
  const ok = (name, cond, detail) => check(where, name, cond, detail);
  const p = await person('chromium', { name: 'Agrim', email: `${world}.agrim@meshfolk.test` });
  try {
    await signIn(p);
    await waitFor(async () => ['/network', '/meet', '/inbox'].includes(p.path()), { timeout: 20000 });
    await sleep(3000);
    ok('a done account (seeded): no tour after sign-in', !(await tourState(p.page)).showing);
    // Before the app loads again: the stored profile says "not done" and was saved just now.
    await p.page.addInitScript(() => {
      if (sessionStorage.getItem('tour-stale-cache')) return;
      const raw = localStorage.getItem('meshfolk-query-cache');
      const saved = raw ? JSON.parse(raw) : null;
      const query = saved?.clientState?.queries?.find((q) => q.queryKey[0] === 'profile' && q.queryKey[1] === 'me');
      if (!query?.state?.data) return sessionStorage.setItem('tour-stale-cache', 'no profile in the cache');
      query.state.data.tour_done_at = null;
      query.state.dataUpdatedAt = Date.now();
      saved.timestamp = Date.now();
      localStorage.setItem('meshfolk-query-cache', JSON.stringify(saved));
      localStorage.removeItem('meshfolk.tourDone');
      sessionStorage.setItem('tour-stale-cache', 'edited');
    });
    const slow = '**/rest/v1/notifications*';
    await p.page.route(slow, async (route) => {
      await sleep(3000);
      await route.continue().catch(() => undefined);
    });
    await p.page.reload({ waitUntil: 'domcontentloaded' });
    // Watched from the reload on: a tour that shows at any moment (even one that closes again
    // once the late catch-up says done) fails.
    let shown = null;
    await waitFor(async () => {
      const t = await tourState(p.page).catch(() => ({ showing: false }));
      if (t.showing) shown = t;
      return false;
    }, { timeout: 4500, step: 100 });
    const edited = await p.page.evaluate(() => sessionStorage.getItem('tour-stale-cache'));
    await p.page.screenshot({ path: path.join(out, 'start-stale-cache.png') });
    ok('a stored "not done" for a done account: no tour after a reload', edited === 'edited' && !shown, `${edited}; ${shown ? `${shown.count} on ${shown.path}` : 'no tour'}`);
    await p.page.unroute(slow);
  } finally {
    await p.ctx.close();
  }

  const q = await person('chromium', { name: 'Uma', email: `r12${stamp}.uma@meshfolk.test`, steps: ON_MEET });
  try {
    await signUpAndOnboard(q, { sentence: 'I repair old radios and teach soldering.' }, { shot: async () => {} }, { keepTour: true });
    const onboarded = Date.now();
    ok('new account: step 1 after onboarding', Boolean(await waitStep(q, 1, 10000)));
    // Another device: Skip tour there (mark_tour_done with the same account).
    const s = await q.session();
    const res = await fetch(`${env.supabaseUrl}/rest/v1/rpc/mark_tour_done`, {
      method: 'POST',
      headers: { apikey: env.anonKey, Authorization: `Bearer ${s.accessToken}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    ok('another device finished the tour (mark_tour_done)', res.ok && Boolean(await tourDoneAt(q)), String(res.status));
    // The profile onboarding wrote is fresh for 30 s; back to the window after that fetches it.
    await sleep(Math.max(0, 31000 - (Date.now() - onboarded)));
    ok('the tour still shows before the app hears of it', (await tourState(q.page)).showing);
    await q.page.evaluate(() => document.dispatchEvent(new Event('visibilitychange', { bubbles: true })));
    const closed = await waitFor(async () => !(await tourState(q.page)).showing, { timeout: 8000 });
    await q.page.screenshot({ path: path.join(out, 'start-done-elsewhere.png') });
    ok('done on another device: the tour that started by itself closes', closed);
    ok('no page errors', q.errors.length === 0, q.errors.join(' | ').slice(0, 300));
  } finally {
    await q.ctx.close();
  }
}

try {
  if (runs('first')) await first();
  if (runs('layout')) {
    for (const engine of engineNames) {
      for (const [w, h] of [[320, 568], [375, 667], [390, 844], [1280, 800]]) {
        for (const scheme of ['light', 'dark']) {
          await layoutRun(engine, w, h, scheme, 'agrim');
          if (accounts.newcomer && ((w === 320 && h === 568) || w === 1280)) await layoutRun(engine, w, h, scheme, 'newcomer');
        }
      }
      // Little room: the card stands on the side with more, or beside its target, and its words scroll.
      await layoutRun(engine, 844, 390, 'light', 'agrim');
      await layoutRun(engine, 320, 568, 'light', 'agrim', { text: 150 });
      await layoutRun(engine, 320, 568, 'light', 'agrim', { text: 200 });
      await layoutRun(engine, 390, 844, 'dark', 'agrim', { text: 200 });
    }
  }
  if (runs('touch')) {
    for (const engine of engineNames) await touchRun(engine, 390, 844);
    await touchRun(engineNames.at(-1), 320, 568);
  }
  if (runs('keys')) {
    for (const engine of engineNames) await keysRun(engine);
  }
  if (runs('motion')) {
    await motionRun(false);
    await motionRun(true);
  }
  if (runs('start')) await startRun();
} catch (e) {
  check('run', 'no crash', false, String(e.stack ?? e).slice(0, 500));
} finally {
  for (const b of Object.values(browsers)) await b.close();
}
console.log(`\n${failed === 0 ? 'all passed' : `${failed} failed`}; screenshots in ${out}`);
process.exit(failed ? 1 : 0);
