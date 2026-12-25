// Meet and Scan in a browser (fixes F11, F12, F21, F22). Fake camera only: the computer's real
// camera never opens. Needs the local stack and the web dev server.
//   node tests/e2e/meet.mjs --out=<dir> [--base=http://localhost:8081]
// Seeds two worlds of its own: meetn (Agrim, Sam, Priya, no connections) and meetu
// (--demo=accepted: Agrim and Priya introduced). About 8 minutes. The scanner stays open after a
// code and says who it was on a card; the rest of meeting somebody is in meeting.mjs.
//
// Meet on short windows (meetLayout.ts), last: in Chromium (meetu Agrim, light) and WebKit (meetu
// Sam, dark; it never opens Scan, and getUserMedia is refused there; skipped where WebKit is not
// installed), both with connections, at 320x568, 375x553 (mobile Safari on a 375x667 phone),
// 375x667 and 390x844: Scan ends at least 16px above the tab bar's top edge, Meet does not scroll,
// and the code has the size below. In windows too short for that (a phone on its side, a page zoomed to
// 200% and 400%) the code comes first, whole over the tab bar, with Scan beside it. Then two scans of meetn Agrim's code in Chromium at 320x568:
// first while he has no connections (the first-run title and line), then connected to Sam.
//
// Meeting somebody draws one picture on both phones: two faces, and a thread that ties them. The chime
// is the knot closing: once, a moment after the popup, and at once with Reduce Motion.
//
// Caveat: headless Chromium plays audio without a tap, so F12 proves that the app calls
// `play()` at the right moment, not that a phone's browser allows it. Two phones, the
// flashlight and the iOS silent switch are not provable here (brief 05, section 12).
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

import { chromium } from 'playwright';

import { fakeCameraArgs, writeY4m } from './lib/camera.mjs';
import { launch, pickEngines } from './lib/engines.mjs';
import { defaultOutDir, localDbUrl, parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { readLiveCode, scanCode, secondsLeft, signIn, skipTour, tab, videoOn } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const stamp = Date.now().toString(36);
const out = path.resolve(String(args.out ?? defaultOutDir(stamp)));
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

const dbUrl = localDbUrl();
if (!dbUrl) throw new Error('no database URL from `supabase status`');
const pg = createRequire(path.join(repoRoot, 'tests/backend/package.json'))('pg');
const db = new pg.Client({ connectionString: dbUrl });
await db.connect();

const seed = (world, ...flags) =>
  execFileSync('npm', ['--prefix', path.join(repoRoot, 'tests/backend'), 'run', 'seed', '--', `--world=${world}`, ...flags], { stdio: 'inherit' });
seed('meetn');
seed('meetu', '--demo=accepted');

// `channel: 'chromium'` (new headless): the headless shell has no video capture.
const browser = await chromium.launch({ channel: 'chromium', args: launchArgs });

/** In every page: record media plays, camera requests and constraint changes. */
const SPY = () => {
  window.__meet = { plays: [], gum: [], applied: [] };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    window.__meet.plays.push({ src: this.currentSrc || this.src, muted: this.muted, at: Date.now() });
    return play.call(this);
  };
  const md = navigator.mediaDevices;
  if (md?.getUserMedia) {
    const gum = md.getUserMedia.bind(md);
    md.getUserMedia = (c) => {
      window.__meet.gum.push(JSON.parse(JSON.stringify(c ?? {})));
      return gum(c);
    };
  }
  const apply = MediaStreamTrack.prototype.applyConstraints;
  MediaStreamTrack.prototype.applyConstraints = function (c) {
    window.__meet.applied.push(JSON.parse(JSON.stringify(c ?? {})));
    return apply.call(this, c);
  };
};

/** Every create_qr_token answer this page gets: { at, status }. */
function codeCalls(p) {
  const calls = [];
  p.page.on('response', (res) => {
    if (res.url().includes('/rpc/create_qr_token')) calls.push({ at: Date.now(), status: res.status() });
  });
  return calls;
}
const dbNow = async () => (await db.query('select now() as t')).rows[0].t;
const codesSince = async (email, since) =>
  (await db.query('select count(*)::int as n from public.qr_tokens t join auth.users u on u.id = t.user_id where u.email = $1 and t.created_at >= $2', [email, since])).rows[0].n;
const unmutedChimes = (p) => p.page.evaluate(() => window.__meet.plays.filter((x) => !x.muted && /connected/.test(x.src)).length);
const clearSpy = (p) => p.page.evaluate(() => { window.__meet.plays.length = 0; });
const tieCount = (p) => p.page.getByTestId('tie-scene').count();
/** Wait until the code on screen has at least `min` seconds left. */
const freshCode = (p, min = 30) => waitFor(async () => ((await secondsLeft(p)) ?? 0) >= min, { timeout: 70000, step: 500 });
const setHidden = (p, hidden) =>
  p.page.evaluate((h) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (h ? 'hidden' : 'visible') });
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
const box = async (locator) => (await locator.first().boundingBox());
const near = (a, b, tol = 1) => Math.abs(a - b) <= tol;
/** Skip the guided tour if it covers the screen (seeded accounts have finished it; it is not under test here). */
const tourOff = async (p) => {
  if (await p.tourStep()) await skipTour(p, { timeout: 2000 });
};

const mk = (world, key, name, extra = {}) =>
  new Person({ browser, name, email: `${world}.${key}@meshfolk.test`, password: 'meshfolk-dev', base, env, camera: true, ...extra });

const people = [];
async function openPerson(p, { reduced = false } = {}) {
  people.push(p);
  await p.open();
  await p.ctx.addInitScript(SPY);
  if (reduced) await p.page.emulateMedia({ reducedMotion: 'reduce' });
  return p;
}

/** One check; on a failure every page it used is screenshotted. */
async function check(name, who, fn) {
  const ok = await R.check(name, fn);
  if (!ok) for (const p of who) await R.shot(p.page, `FAIL-${p.label}`);
  return ok;
}

/** Watch a popup, its picture and its chime, polling every 50 ms, from before the scan. */
function watchTie(p, popupText, until) {
  const w = { popupAt: null, tie: false, chimeAfter: null };
  w.done = (async () => {
    while (w.popupAt === null || Date.now() < w.popupAt + until) {
      if (w.popupAt === null && (await p.seen(popupText).catch(() => false))) w.popupAt = Date.now();
      w.tie ||= (await tieCount(p).catch(() => 0)) > 0;
      await sleep(50);
    }
    const at = await p.page.evaluate(() => window.__meet.plays.find((x) => !x.muted && /connected/.test(x.src))?.at ?? null);
    w.chimeAfter = at === null ? null : at - w.popupAt;
  })();
  return w;
}

let allOk = true;
try {
  // ── Meetn: Agrim, Sam, Priya, no connections ───────────────────────────────────────────────
  const A = await openPerson(mk('meetn', 'agrim', 'Agrim'));
  const S = await openPerson(mk('meetn', 'sam', 'Sam'));
  const P = await openPerson(mk('meetn', 'priya', 'Priya'));
  const aCalls = codeCalls(A);
  const sCalls = codeCalls(S);
  const pCalls = codeCalls(P);
  await signIn(A);
  await signIn(S);
  await signIn(P);
  for (const p of [A, S, P]) await tourOff(p);

  // ── F21 ────────────────────────────────────────────────────────────────────────────────────
  const rounds = await check('F21-1 20 rounds of Network, Meet, Inbox, Meet make one code', [A], async () => {
    const t0 = await dbNow();
    const before = aCalls.length;
    const start = Date.now();
    for (let i = 0; i < 20; i++) {
      for (const t of ['Network', 'Meet', 'Inbox', 'Meet']) {
        await tab(A, t).first().click();
        await sleep(90);
      }
    }
    const took = (Date.now() - start) / 1000;
    await sleep(2000);
    const calls = aCalls.length - before;
    const rows = await codesSince(A.email, t0);
    const left = await secondsLeft(A);
    // How fast they go is the machine's: only past a code's 60 s would a second one be right.
    expect(took < 55, `the rounds took ${took.toFixed(1)} s, as long as a code lives: they show nothing`);
    expect(calls === 1, `${calls} create_qr_token calls (statuses ${aCalls.slice(before).map((c) => c.status)})`);
    expect(rows === 1, `${rows} rows in qr_tokens`);
    // From the code's own call, which under load comes up to a second after the first press. The line
    // counts whole seconds up and changes once a second, so it may say up to 2 more than there are.
    const age = (Date.now() - aCalls[before].at) / 1000;
    expect(left !== null && left <= 62 - age, `${left} s left, ${age.toFixed(1)} s after the code was made`);
    return `${calls} call, ${rows} row, rounds ${took.toFixed(1)} s, ${left} s left`;
  });
  allOk &&= rounds;

  allOk = (await check('F21-2 hiding and showing the page 5 times makes no code', [A], async () => {
    expect(await freshCode(A, 30), 'no code with 30 s left');
    const before = aCalls.length;
    for (let i = 0; i < 5; i++) {
      await setHidden(A, true);
      await sleep(300);
      await setHidden(A, false);
      await sleep(600);
    }
    await sleep(2000);
    const calls = aCalls.length - before;
    expect(calls === 0, `${calls} calls`);
    return '0 calls';
  })) && allOk;

  allOk = (await check('F21-3 opening and closing Scan 3 times makes no code', [A], async () => {
    expect(await freshCode(A, 30), 'no code with 30 s left');
    const before = aCalls.length;
    for (let i = 0; i < 3; i++) {
      await A.tap(A.button('Scan'), 'Scan');
      expect(await waitFor(() => videoOn(A), { timeout: 15000 }), `no camera (path ${A.path()})`);
      await sleep(800);
      await A.tap(A.button('Close camera'), 'Close camera');
      expect(await waitFor(async () => A.path() === '/meet', { timeout: 10000 }), `not back on Meet (path ${A.path()})`);
      await sleep(800);
    }
    const calls = aCalls.length - before;
    expect(calls === 0, `${calls} calls`);
    return '0 calls';
  })) && allOk;

  allOk = (await check('F21-4 away from Meet for 2 minutes, then back: exactly one new code', [A], async () => {
    await A.tap(tab(A, 'Network'), 'Network tab');
    const t0 = await dbNow();
    const before = aCalls.length;
    await sleep(125000);
    const away = aCalls.length - before;
    await A.tap(tab(A, 'Meet'), 'Meet tab');
    await sleep(5000);
    const after = aCalls.length - before - away;
    const rows = await codesSince(A.email, t0);
    const left = await secondsLeft(A);
    expect(away === 0, `${away} calls while away`);
    expect(after === 1, `${after} calls after the return`);
    expect(rows === 1, `${rows} rows in qr_tokens`);
    expect(left !== null && left >= 55, `${left} s left`);
    return `${away} calls away, ${after} after, ${rows} row, ${left} s left`;
  })) && allOk;

  allOk = (await check('F21-5 rate limited: the line shows, tab switches fetch nothing, one retry after 60 s', [A], async () => {
    const routed = [];
    const body = JSON.stringify({ code: 'P0001', message: 'rate_limited', details: null, hint: null });
    const pattern = '**/rest/v1/rpc/create_qr_token';
    await A.page.route(pattern, (route) => {
      routed.push(Date.now());
      return route.fulfill({ status: 400, contentType: 'application/json', body });
    });
    const before = aCalls.length;
    await A.goto('/meet');
    const line = 'Too many new codes. Your next one is ready in a minute.';
    expect(await A.waitSeen(line, 20000), 'the rate-limit line never showed');
    const first = routed[0];
    for (let i = 0; i < 10; i++) {
      await A.tap(tab(A, 'Network'), 'Network tab');
      await sleep(500);
      await A.tap(tab(A, 'Meet'), 'Meet tab');
      await sleep(500);
    }
    const lineStill = await A.seen(line);
    await sleep(Math.max(0, first + 50000 - Date.now()));
    await A.page.unroute(pattern);
    await sleep(Math.max(0, first + 70000 - Date.now()));
    const mine = aCalls.slice(before).map((c) => ({ ...c, rel: (c.at - first) / 1000 }));
    const early = mine.filter((c) => c.rel > 1 && c.rel < 59);
    const retry = mine.filter((c) => c.rel >= 59 && c.rel <= 64);
    expect(routed.length === 1, `the routed handler ran ${routed.length} times`);
    expect(lineStill, 'the line was gone after the tab switches');
    expect(early.length === 0, `calls between 1 s and 59 s: ${JSON.stringify(early)}`);
    expect(retry.length === 1 && retry[0].status === 200, `calls between 59 s and 64 s: ${JSON.stringify(retry)}`);
    expect((await secondsLeft(A)) !== null, 'no code showing after the retry');
    return `retry at ${retry[0]?.rel.toFixed(1)} s, status ${retry[0]?.status}`;
  })) && allOk;

  // ── F11 ────────────────────────────────────────────────────────────────────────────────────
  const sizes = [
    [320, 568, 256, 176],
    [375, 667, 311, 176],
    [390, 844, 326, 217],
  ];
  for (const [i, [W, H, side, holeY]] of sizes.entries()) {
    allOk = (await check(`F11-${i + 1} the camera fills the screen and nothing overlaps at ${W}x${H}`, [S], async () => {
      await S.page.setViewportSize({ width: W, height: H });
      await S.goto('/meet/scan');
      expect(await waitFor(() => videoOn(S), { timeout: 20000 }), `the camera did not start (path ${S.path()})`);
      await sleep(500);
      await R.shot(S.page, `scan-${W}x${H}`);
      const v = await box(S.page.locator('video'));
      expect(v && near(v.x, 0) && near(v.y, 0) && near(v.width, W) && near(v.height, H), `video box ${JSON.stringify(v)}`);
      const hole = await box(S.page.getByRole('img', { name: 'Camera view. Scan a code' }));
      expect(hole && near(hole.width, side) && near(hole.height, side), `hole size ${hole?.width}x${hole?.height}, wanted ${side}`);
      expect(near(hole.x, 32) && near(hole.y, holeY), `hole at ${hole.x},${hole.y}, wanted 32,${holeY}`);
      const close = await box(S.button('Close camera'));
      const title = await box(S.page.getByRole('heading', { name: 'Point at their code.' }));
      const caption = await box(S.text('It connects as soon as it reads.'));
      const show = await box(S.button('Show my code'));
      expect(close && title && caption && show, 'a part of the screen is missing');
      expect(close.y + close.height <= title.y, `Close (${close.y + close.height}) is over the title (${title.y})`);
      expect(title.y + title.height <= hole.y - 8, `the title (${title.y + title.height}) is too near the hole (${hole.y})`);
      expect(hole.y + hole.height <= caption.y - 8, `the hole (${hole.y + hole.height}) is too near the caption (${caption.y})`);
      expect(caption.y + caption.height <= show.y, `the caption (${caption.y + caption.height}) is over the button (${show.y})`);
      expect(show.y + show.height <= H - 39, `the button bottom is ${show.y + show.height}, wanted at most ${H - 39}`);
      const torch = await S.page.getByRole('button', { name: /flashlight/i }).count();
      expect(torch === 0, `${torch} flashlight buttons on the web`);
      return `video ${v.width}x${v.height}, hole ${hole.width}x${hole.height} at ${hole.x},${hole.y}`;
    })) && allOk;
  }

  allOk = (await check('F11-4 the web camera asks for the back camera and a sharper picture', [S], async () => {
    await sleep(3000);
    const spy = await S.page.evaluate(() => window.__meet);
    const gum = JSON.stringify(spy.gum[0] ?? null);
    const sharper = spy.applied.some((c) => c?.width?.ideal === 1920);
    const transform = await S.page.evaluate(() => getComputedStyle(document.querySelector('video')).transform);
    expect(gum.includes('environment'), `getUserMedia asked for ${gum}`);
    expect(sharper, `applyConstraints calls: ${JSON.stringify(spy.applied)}`);
    expect(transform === 'matrix(-1, 0, 0, 1, 0, 0)', `the preview transform is ${transform}`);
    return `gum ${gum}, ${spy.applied.length} applyConstraints, preview ${transform}`;
  })) && allOk;

  allOk = (await check('F11-5 Show my code goes to Meet', [S], async () => {
    await S.tap(S.button('Show my code'), 'Show my code');
    expect(await waitFor(async () => S.path() === '/meet', { timeout: 10000 }), `path ${S.path()}`);
    await S.page.setViewportSize({ width: 390, height: 844 });
    return 'on /meet';
  })) && allOk;

  // ── F12 ────────────────────────────────────────────────────────────────────────────────────
  allOk = (await check("F12-1 Sam scans Priya's code: both see the popup, the tie and its chime; Priya gets a new code, Sam keeps his", [S, P], async () => {
    await P.goto('/meet');
    await tourOff(P);
    await P.tap(tab(P, 'Meet'), 'Meet tab');
    await S.goto('/meet');
    await tourOff(S);
    expect(await freshCode(S, 40), 'Sam has no code with 40 s left');
    expect(await freshCode(P, 40), 'Priya has no code with 40 s left');
    await readLiveCode(S, { minLeft: 40 });
    await clearSpy(S);
    await clearSpy(P);
    const sBefore = sCalls.length;
    const pBefore = pCalls.length;
    const wS = watchTie(S, "You're connected with Priya", 4000);
    const wP = watchTie(P, "You're connected with Sam", 4000);
    await scanCode(S, P, camFile);
    expect(await P.waitSeen("You're connected with Sam", 10000), 'Priya never saw "You\'re connected with Sam"');
    await Promise.all([wS.done, wP.done]);
    for (const [who, w] of [['Sam', wS], ['Priya', wP]]) {
      expect(w.tie, `${who}: no picture of the two`);
      expect(w.chimeAfter > 500 && w.chimeAfter < 2500, `${who}: the knot closed ${w.chimeAfter} ms after the popup`);
    }
    const chimes = [await unmutedChimes(S), await unmutedChimes(P)];
    expect(chimes[0] === 1 && chimes[1] === 1, `unmuted chimes: Sam ${chimes[0]}, Priya ${chimes[1]}`);
    const pNew = pCalls.length - pBefore;
    const sNew = sCalls.length - sBefore;
    const priyaWithin = wP.popupAt !== null && pCalls.slice(pBefore).every((c) => c.at - wP.popupAt < 3000);
    expect(pNew === 1 && priyaWithin, `Priya made ${pNew} calls (${JSON.stringify(pCalls.slice(pBefore))}), popup at ${wP.popupAt}`);
    expect(sNew === 0, `Sam made ${sNew} calls`);
    return `the knot closed ${wS.chimeAfter} ms (Sam) and ${wP.chimeAfter} ms (Priya) after the popup, chimes ${chimes}, Priya ${pNew} new code, Sam ${sNew}`;
  })) && allOk;

  // ── F22 ────────────────────────────────────────────────────────────────────────────────────
  allOk = (await check("F22-1 Sam scans Priya's new code: already connected; Priya gets the toast and a new code; nothing is duplicated", [S, P], async () => {
    await S.closePopups();
    await P.closePopups();
    await clearSpy(S);
    await clearSpy(P);
    const pBefore = pCalls.length;
    const wS = watchTie(S, "You're already connected with Priya", 2000);
    await scanCode(S, P, camFile, { expect: 'already' });
    expect(S.path() === '/meet/scan' && (await videoOn(S)), 'the camera closed');
    expect((await S.button('Next person').count()) === 1, 'no button "Next person"');
    expect((await S.button('Message Priya').count()) === 1, 'no way to message Priya');
    await R.shot(S.page, 'already-sam');
    await wS.done;
    expect(!wS.tie, 'the picture of a new connection showed again');
    expect((await unmutedChimes(S)) === 0, 'a chime played for Sam');
    expect(await P.waitSeen('Already connected with Sam.', 10000), 'Priya never saw "Already connected with Sam."');
    await R.shot(P.page, 'already-priya-toast');
    await sleep(3000);
    const pNew = pCalls.length - pBefore;
    expect(pNew === 1, `Priya made ${pNew} calls`);
    const met = (
      await db.query(
        `select count(*)::int as n from public.connections c
           join auth.users a on a.id = c.user_a join auth.users b on b.id = c.user_b
          where a.email in ('meetn.sam@meshfolk.test','meetn.priya@meshfolk.test')
            and b.email in ('meetn.sam@meshfolk.test','meetn.priya@meshfolk.test') and c.kind = 'met'`,
      )
    ).rows[0].n;
    expect(met === 2, `${met} met rows`);
    const notes = (
      await db.query(
        `select u.email, n.kind, count(*)::int as n from public.notifications n join auth.users u on u.id = n.user_id
          where u.email in ('meetn.sam@meshfolk.test','meetn.priya@meshfolk.test') group by 1, 2 order by 1, 2`,
      )
    ).rows;
    const count = (email, kind) => notes.find((r) => r.email === email && r.kind === kind)?.n ?? 0;
    expect(count('meetn.priya@meshfolk.test', 'already_connected') === 1, `Priya already_connected ${count('meetn.priya@meshfolk.test', 'already_connected')}`);
    expect(count('meetn.priya@meshfolk.test', 'connected') === 1, `Priya connected ${count('meetn.priya@meshfolk.test', 'connected')}`);
    expect(count('meetn.sam@meshfolk.test', 'connected') === 1, `Sam connected ${count('meetn.sam@meshfolk.test', 'connected')}`);
    expect(count('meetn.sam@meshfolk.test', 'already_connected') === 0, 'Sam has an already_connected notification');
    return `2 met rows; notifications ${JSON.stringify(notes)}`;
  })) && allOk;

  allOk = (await check('F22-2 Message opens the direct chat', [S], async () => {
    await S.tap(S.button('Message Priya'), 'Message');
    expect(await waitFor(async () => S.path().startsWith('/chat/'), { timeout: 10000 }), `path ${S.path()}`);
    return S.path();
  })) && allOk;

  // ── F22: an introduction becomes met ───────────────────────────────────────────────────────
  const A2 = await openPerson(mk('meetu', 'agrim', 'Agrim'));
  const P2 = await openPerson(mk('meetu', 'priya', 'Priya'), { reduced: true });
  await signIn(A2);
  await signIn(P2);
  allOk = (await check("F22-3 Priya scans Agrim's code after an introduction: the met line on both, the tie finished at once with Reduce Motion", [A2, P2], async () => {
    for (const p of [A2, P2]) await tourOff(p);
    await A2.goto('/meet');
    await tourOff(A2);
    await A2.tap(tab(A2, 'Meet'), 'Meet tab');
    await clearSpy(A2);
    await clearSpy(P2);
    const line = "You've met in person. You're fully connected now.";
    const wA = watchTie(A2, "You're connected with Priya", 3500);
    const wP = watchTie(P2, "You're connected with Agrim", 3500);
    await scanCode(P2, A2, camFile);
    expect(await A2.waitSeen("You're connected with Priya", 10000), 'Agrim never saw "You\'re connected with Priya"');
    expect(await P2.seen(line), 'Priya\'s card has no met line');
    expect(await A2.waitSeen(line, 5000), 'Agrim\'s popup has no met line');
    await R.shot(A2.page, 'upgraded-agrim');
    await R.shot(P2.page, 'upgraded-priya');
    await Promise.all([wA.done, wP.done]);
    expect(wA.tie && wP.tie, `the picture: Agrim ${wA.tie}, Priya ${wP.tie}`);
    expect(wP.chimeAfter < 500, `with Reduce Motion the chime came ${wP.chimeAfter} ms after the popup`);
    expect(wA.chimeAfter > 500 && wA.chimeAfter < 2500, `Agrim: the knot closed ${wA.chimeAfter} ms after the popup`);
    const chimes = [await unmutedChimes(A2), await unmutedChimes(P2)];
    expect(chimes[0] === 1 && chimes[1] === 1, `unmuted chimes: Agrim ${chimes[0]}, Priya ${chimes[1]}`);
    const rows = (
      await db.query(
        `select c.kind, count(*)::int as n from public.connections c
           join auth.users a on a.id = c.user_a join auth.users b on b.id = c.user_b
          where a.email in ('meetu.agrim@meshfolk.test','meetu.priya@meshfolk.test')
            and b.email in ('meetu.agrim@meshfolk.test','meetu.priya@meshfolk.test') group by 1`,
      )
    ).rows;
    expect(rows.length === 1 && rows[0].kind === 'met' && rows[0].n === 2, `connections between them: ${JSON.stringify(rows)}`);
    return `chimes ${chimes}, rows ${JSON.stringify(rows)}`;
  })) && allOk;

  // ── Meet on short windows (brief 11) ───────────────────────────────────────────────────────
  // [width, height, code side].
  const fits = [
    [320, 568, 243],
    [375, 553, 227],
    [375, 667, 325],
    [390, 844, 340],
  ];
  const meetBoxes = (p) =>
    p.page.evaluate(() => {
      const vis = (sel) => [...document.querySelectorAll(sel)].find((e) => e.getClientRects().length) ?? null;
      const r = (e) => (e ? (({ x, y, width, height }) => ({ x, y, w: width, h: height }))(e.getBoundingClientRect()) : null);
      const scanBox = vis('[data-testid="tour-meet-scan"]');
      let scroller = null;
      for (let n = vis('[data-testid="tour-meet-qr"]'); n; n = n.parentElement) {
        if (/(auto|scroll)/.test(getComputedStyle(n).overflowY)) {
          scroller = { sh: n.scrollHeight, ch: n.clientHeight };
          break;
        }
      }
      const doc = document.scrollingElement;
      return {
        title: r(vis('[role="heading"]')),
        code: r(vis('[data-testid="tour-meet-qr"]')),
        scan: r(scanBox?.querySelector('button, [role="button"]') ?? scanBox),
        tabs: r(vis('[role="tablist"][aria-label="Tabs"]')),
        scroller,
        page: { sh: doc.scrollHeight, ch: doc.clientHeight },
      };
    });
  async function fitCheck(p, engine) {
    for (const [W, H, side] of fits) {
      allOk = (await check(`fit ${engine} ${W}x${H}: Scan above the tab bar, Meet does not scroll, code ${side}`, [p], async () => {
        await p.page.setViewportSize({ width: W, height: H });
        await sleep(800);
        const m = await meetBoxes(p);
        await R.shot(p.page, `fit-${engine}-${W}x${H}`);
        expect(m.title && m.code && m.scan && m.tabs && m.scroller, `missing: ${JSON.stringify(m)}`);
        const gap = m.tabs.y - (m.scan.y + m.scan.h);
        expect(gap >= 15.5, `Scan ends at ${m.scan.y + m.scan.h}, the tab bar starts at ${m.tabs.y} (${gap}px)`);
        expect(m.scroller.sh <= m.scroller.ch + 0.5, `Meet scrolls: ${m.scroller.sh} over ${m.scroller.ch}`);
        expect(m.page.sh <= m.page.ch + 0.5, `the page scrolls: ${m.page.sh} over ${m.page.ch}`);
        expect(near(m.code.w, side) && near(m.code.h, side), `code ${m.code.w}x${m.code.h}, wanted ${side}`);
        expect(m.title.y + m.title.h < m.code.y && m.code.y + m.code.h < m.scan.y, 'title, code and Scan out of order or overlapping');
        return `title ${m.title.y}, code ${m.code.y}+${m.code.w}, Scan ${m.scan.y}..${m.scan.y + m.scan.h}, tab bar ${m.tabs.y} (${gap}px), scroll ${m.scroller.sh}/${m.scroller.ch}`;
      })) && allOk;
    }
  }
  // [width, height]: on its side in a browser, then 1366x650 and 1280x720 at 200%, and 1280x1024 at 400%.
  const shorts = [[844, 390], [667, 375], [740, 360], [932, 430], [915, 412], [683, 325], [640, 360], [320, 256]];
  async function shortCheck(p, engine) {
    allOk = (await check(`short ${engine}: the whole code over the tab bar with Scan beside it, without scrolling`, [p], async () => {
      const notes = [];
      for (const [W, H] of shorts) {
        await p.page.setViewportSize({ width: W, height: H });
        await sleep(800);
        const m = await meetBoxes(p);
        await R.shot(p.page, `short-${engine}-${W}x${H}`);
        expect(m.code.y >= 0 && m.code.y + m.code.h <= m.tabs.y, `${W}x${H}: code ${m.code.y}..${m.code.y + m.code.h}, tab bar ${m.tabs.y}`);
        expect(m.code.w >= Math.min(192, H - 140), `${W}x${H}: code ${m.code.w}`);
        expect(m.scan.x >= m.code.x + m.code.w && m.scan.y + m.scan.h <= m.tabs.y, `${W}x${H}: Scan ${JSON.stringify(m.scan)}`);
        notes.push(`${W}x${H}: ${m.code.w}`);
      }
      await p.page.setViewportSize({ width: 390, height: 844 });
      return notes.join(', ');
    })) && allOk;
  }
  await A2.closePopups();
  await A2.goto('/meet');
  await tourOff(A2);
  await freshCode(A2, 1);
  await fitCheck(A2, 'chromium');
  await shortCheck(A2, 'chromium');

  const wkBrowser = (await pickEngines(args, (line) => R.record('fit webkit', 'skip', line))).includes('webkit') ? await launch('webkit') : null;
  if (wkBrowser) try {
    const W2 = new Person({ browser: wkBrowser, name: 'Sam', email: 'meetu.sam@meshfolk.test', password: 'meshfolk-dev', base, env, dark: true, label: 'wk-sam' });
    people.push(W2);
    await W2.open();
    // WebKit has no fake camera: nothing here may ask for one.
    await W2.ctx.addInitScript(() => {
      if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = () => Promise.reject(new Error('no camera in this test'));
    });
    await signIn(W2);
    await W2.goto('/meet', { ready: () => W2.seen('Scan') });
    await tourOff(W2);
    await fitCheck(W2, 'webkit');
    await shortCheck(W2, 'webkit');
    await W2.close();
    people.splice(people.indexOf(W2), 1);
  } finally {
    await wkBrowser.close().catch(() => {});
  }

  // The smaller codes scan, at 320x568: Agrim (meetn, no connections yet: the first-run Meet)
  // is scanned by Sam; then, connected, by Priya.
  for (const [scanner, side] of [[S, 215], [P, 243]]) {
    allOk = (await check(`fit-scan ${scanner.name} scans Agrim's ${side}px code at 320x568`, [scanner, A], async () => {
      await scanner.closePopups();
      if (scanner.path() !== '/meet') await scanner.goto('/meet');
      await A.closePopups();
      if (A.path() !== '/meet') await A.goto('/meet');
      await A.page.setViewportSize({ width: 320, height: 568 });
      const sized = await waitFor(async () => near((await meetBoxes(A)).code?.w ?? 0, side), { timeout: 10000 });
      const m = await meetBoxes(A);
      expect(sized, `Agrim's code is ${m.code?.w}px, wanted ${side}`);
      const r = await scanCode(scanner, A, camFile);
      expect(await A.waitSeen(`You're connected with ${scanner.name}`, 10000), `Agrim never saw "You're connected with ${scanner.name}"`);
      await R.shot(A.page, `fit-scan-agrim-320x568-${side}`);
      return `read ${r.link.slice(0, 40)}..., popup after ${r.ms} ms; Meet scrolls ${m.scroller.sh - m.scroller.ch}px`;
    })) && allOk;
  }
} finally {
  const ok = R.finish();
  for (const p of people) await p.close();
  await browser.close().catch(() => {});
  await db.end().catch(() => {});
  process.exitCode = ok && allOk ? 0 : 1;
}
