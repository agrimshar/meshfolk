// Meeting somebody, in a real browser with real accounts: the page behind a scanned code, the
// owner's yes, a bump, the scanner that stays open, and meeting again.
//
//   node tests/e2e/meeting.mjs [--base=http://localhost:8081] [--out=<dir>] [--only=link,bump,scan,meet]
//
// World meeting (seeded: Agrim, Sam, Priya, no connections) and new accounts of its own, so it can
// run again at once. The fake camera only; the bump's jolt is a long press (localStorage
// `meshfolk-dev:bump`, development builds).
//
// link  A plain fetch uses no code up. Signed out: the page names nobody, joining is a name and an
//       account, a reload loses nothing, and Connect asks. The owner gets a new code at once and
//       "Nora scanned your code" over any screen; "Not now" tells the other side nothing; "Connect"
//       celebrates on both phones, and the page behind has moved on. A code that is over ends on "You're in.", never on an error,
//       and the way to the scanner and back keeps "Now let them scan your code.": no form before the first person.
//       Sign-out forgets the code. A second person of the owner's queues behind the first.
//       On a small phone the toast leaves my next code readable. In a small window both ways in are in view. A code from a slow phone, 100 seconds old, still asks;
//       a question can be reported, and the other side learns nothing.
// bump  Both phones show the same picture and number; two yeses connect; "Different", or X after my
//       own yes, ends it on both. A line about them is kept by "Say hello" and by X, and only Cancel throws it away.
// scan  Two people in a row with the camera open. A lost answer never reads as an expired code, and a
//       reload repeats no popup. Another app's code is named as that. No camera: words that are true in a browser. Then the same
//       person days later: "Good to see you again" with the day, on both phones.
// meet  Scan ends above the tab bar and the code does not move at 320x568, 375x667 and 390x844, with
//       and without Bump. At 200% text the whole code is above the tab bar, and Scan can be reached.
//
// Prints one line per check, saves numbered screenshots and results.json into --out, exits 1 if a
// check failed. Needs the app at --base (`npm run web`), the local Supabase stack and Chromium.
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright';

import { fakeCameraArgs, writeY4m } from './lib/camera.mjs';
import { localDbUrl, parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { readLiveCode, signIn, skipTour, videoOn } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const stamp = Date.now().toString(36);
const R = createReport(path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-meeting-${stamp}`))));
const env = readEnv();
const only = args.only ? String(args.only).split(',') : null;
const part = (name) => !only || only.includes(name);

const backend = createRequire(path.join(repoRoot, 'tests/backend/package.json'));
const db = new (backend('pg').Client)({ connectionString: localDbUrl() });
await db.connect();
execFileSync('npm', ['--prefix', path.join(repoRoot, 'tests/backend'), 'run', 'seed', '--', '--world=meeting'], { stdio: 'pipe' });
// Questions that an earlier run left open would come up over every screen.
await db.query("delete from public.link_claims c using auth.users u where u.id = c.owner_id and u.email like 'meeting.%'");

const cam = path.join(R.out, 'camera.y4m');
writeY4m(cam, null);
const browser = await chromium.launch({ channel: 'chromium', args: fakeCameraArgs(cam) });
const people = [];

async function known(name, options = {}) {
  const p = await new Person({ browser, base, env, name, email: `meeting.${name.toLowerCase()}@meshfolk.test`, password: 'meshfolk-dev', ...options }).open();
  people.push(p);
  await signIn(p);
  await p.rpc('mark_tour_done');
  return p;
}
/** A new account with a name, made without the screens; then signed in through them. */
async function made(name, avatar, options = {}) {
  const email = `meeting.${name.toLowerCase()}-${stamp}@meshfolk.test`;
  const headers = { apikey: env.anonKey, 'Content-Type': 'application/json' };
  const res = await fetch(`${env.supabaseUrl}/auth/v1/signup`, { method: 'POST', headers, body: JSON.stringify({ email, password: 'meshfolk-dev' }) });
  const { access_token: token } = await res.json();
  expect(token, `no account for ${name}`);
  const call = (fn, body) => fetch(`${env.supabaseUrl}/rest/v1/rpc/${fn}`, { method: 'POST', headers: { ...headers, Authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
  const saved = await call('update_profile', { p_first_name: name, p_bio: null, p_tags: [], p_avatar: avatar });
  expect(saved.ok, `no name for ${name}: ${await saved.text()}`);
  await call('mark_tour_done', {});
  const p = await new Person({ browser, base, env, name, email, password: 'meshfolk-dev', ...options }).open();
  people.push(p);
  await signIn(p);
  return p;
}
const stranger = async (name, options = {}) => {
  const p = await new Person({ browser, base, env, name, email: `meeting.${name.toLowerCase()}-${stamp}@meshfolk.test`, password: 'meshfolk-dev', record: true, ...options }).open();
  people.push(p);
  return p;
};
const tokenOf = async (p) => {
  const { body } = await p.rpc('create_qr_token');
  expect(body?.token, `no code for ${p.name}: ${JSON.stringify(body)}`);
  return body.token;
};
const usedUp = async (p) => {
  const { rows } = await db.query('select count(*)::int as n from public.link_claims where owner_id = $1', [(await p.session()).userId]);
  return rows[0].n;
};
/** The popup's words. Network behind it may name the same people. */
const popupText = (p) => p.page.getByRole('dialog').filter({ visible: true }).first().innerText();
const callsTo = (p, fn) => p.received.filter((r) => r.url.endsWith(`/rpc/${fn}`)).length;
const wide = (p) => p.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
/** The email form that opens from the page of a code, and the name step. */
async function join(p) {
  await p.tap(p.button('Continue with email'), 'Continue with email');
  expect(await p.waitSeen('Create your account'), 'the form did not open on a new account');
  await p.fill('Email', p.email);
  await p.fill('Password', p.password);
  await p.tap(p.role('checkbox', /18 or older/), '18 or older');
  await p.tap(p.button('Create account'), 'Create account');
  expect(await waitFor(() => p.path() === '/name', { timeout: 30000 }), `no name step (at ${p.path()})`);
  await p.fill('First name', p.name);
  await p.tap(p.button('Continue'), 'Continue');
}

if (part('link')) {
  const sam = await known('Sam');
  const nora = await stranger('Nora');
  let link;

  await R.check('link: a plain fetch of the page uses no code up', async () => {
    const before = await usedUp(sam);
    link = `/c/${await tokenOf(sam)}`;
    const res = await fetch(base + link, { headers: { 'User-Agent': 'WhatsApp/2.23 A' } });
    expect(res.ok, `HTTP ${res.status}`);
    expect((await usedUp(sam)) === before, 'the code was used up');
  });

  await R.check('link: signed out, the page names nobody and offers an account', async () => {
    await nora.goto(link, { ready: () => nora.seen('You scanned a meshfolk code.') });
    expect(await waitFor(async () => callsTo(nora, 'claim_qr_token') === 1), 'the code was not claimed');
    await sleep(700);
    await R.shot(nora.page, 'join');
    expect(!/Sam/.test(await nora.bodyText()), 'the page names the owner');
    expect(!nora.received.some((r) => r.url.includes('claim_qr_token') && /Sam/.test(r.body)), 'the answer names the owner');
    expect((await nora.page.title()).toLowerCase().includes('sam') === false, 'the title names the owner');
  });

  await R.check('link: signed out in a small window, both ways in are in view and there is one heading', async () => {
    const token = await tokenOf(sam);
    for (const [width, height] of [[320, 568], [375, 553], [390, 664]]) {
      const p = await stranger('Small', { viewport: { width, height } });
      await p.goto(`/c/${token}`, { ready: () => p.seen('You scanned a meshfolk code.') });
      await sleep(700);
      await R.shot(p.page, `join-${width}x${height}`);
      const last = await p.button('Continue with email').boundingBox();
      expect(last && last.y + last.height <= height, `${width}x${height}: "Continue with email" ends at ${last?.y + last?.height}`);
      expect((await p.page.getByRole('heading').count()) === 1, `${width}x${height}: ${await p.page.getByRole('heading').count()} headings`);
      expect((await wide(p)) <= 0, `${width}x${height}: it sticks out sideways`);
      await p.ctx.close();
    }
  });

  await R.check('link: the owner\'s code is a new one at once', async () => {
    await sam.goto('/meet', { ready: () => sam.seen(/^New code in/, {}) });
    const first = await waitFor(() => readLiveCode(sam));
    const other = await stranger('Kit');
    await other.goto(`/c/${first.token}`, { ready: () => other.seen('You scanned a meshfolk code.') });
    expect(await sam.waitSeen('Scanned. Give them a moment.'), 'the owner is not told that it worked');
    await sleep(400);
    const said = await sam.page.getByText('Scanned. Give them a moment.').filter({ visible: true }).last().boundingBox();
    const scan = await sam.button('Scan').boundingBox();
    expect(said && scan && said.y + said.height < scan.y, `the toast (to ${said?.y + said?.height}) lies on Scan (from ${scan?.y})`);
    const changed = await waitFor(async () => (await readLiveCode(sam, { minLeft: 0 })).token !== first.token, { timeout: 12000, step: 500 });
    expect(changed, 'still the used code');
    // On a small phone the toast has little room between the code and Scan, and the next person may scan now.
    const quiet = () => waitFor(async () => !(await sam.seen('Scanned. Give them a moment.')), { timeout: 8000 });
    for (const [width, height] of [[320, 568], [375, 667]]) {
      expect(await quiet(), 'the toast stays');
      await sam.page.setViewportSize({ width, height });
      const one = await readLiveCode(sam, { minLeft: 20 });
      await other.goto(`/c/${one.token}`, { ready: () => other.seen('You scanned a meshfolk code.') });
      expect(await sam.waitSeen('Scanned. Give them a moment.'), `${width}x${height}: no toast`);
      const next = await readLiveCode(sam, { minLeft: 0 }).catch(() => null);
      expect(await sam.seen('Scanned. Give them a moment.'), `${width}x${height}: the toast was gone already`);
      expect(next, `${width}x${height}: the toast lies on my code, so no camera reads it`);
      await R.shot(sam.page, `scanned-${width}`);
    }
    await sam.page.setViewportSize({ width: 390, height: 844 });
  });

  await R.check('link: an account, a name, a reload, and "Connect" asks', async () => {
    await join(nora);
    expect(await nora.waitSeen("You're in, Nora."), `at ${nora.path()}: ${(await nora.bodyText()).slice(0, 120)}`);
    expect(!(await nora.seen('That code has expired')), 'it says the code has expired');
    await R.shot(nora.page, 'connect');
    await nora.goto(link, { ready: () => nora.seen("You're in, Nora.") });
    expect(callsTo(nora, 'ask_to_connect') === 0, 'it asked by itself');
    await nora.tap(nora.button('Connect'), 'Connect');
    expect(await nora.waitSeen('Waiting for their yes'), 'no waiting state');
    await sleep(500);
    await R.shot(nora.page, 'waiting');
    const focused = await nora.page.evaluate(() => document.activeElement?.textContent);
    expect(focused === 'Waiting for their yes', `focus is on "${focused}", not on the new title`);
  });

  const priya = await known('Priya');
  await R.check('link: two people queue over any screen, "Not now" tells the other nothing', async () => {
    await sam.goto('/network', { ready: () => sam.seen('Nora scanned your code') });
    await priya.goto(`/c/${await tokenOf(sam)}`, { ready: () => priya.button('Connect').count() });
    await priya.tap(priya.button('Connect'), 'Connect');
    expect(await priya.waitSeen('Waiting for their yes'), 'Priya does not wait');
    await sleep(1200);
    expect((await sam.page.getByRole('dialog').filter({ visible: true }).count()) === 1, 'two popups at once');
    await R.shot(sam.page, 'ask');
    // Whoever is on top is answered; the other one comes next.
    expect(/Nora scanned your code/.test(await popupText(sam)), 'the open question changed under the finger');
    await sam.tap(sam.button('Connect'), 'Connect');
    expect(await sam.waitSeen("You're connected with Nora"), 'no celebration for Sam');
    expect(await nora.waitSeen("You're connected with Sam"), 'no celebration for Nora');
    await sleep(1500);
    await R.shot(sam.page, 'connected-owner');
    await R.shot(nora.page, 'connected-visitor');
    expect(!/Priya/.test(await popupText(sam)), 'the celebration names somebody else');
    // Under the celebration Nora's page has moved on already.
    await nora.tap(nora.button('Close'), 'Close');
    await sleep(400);
    expect(nora.path() === '/meet' && !(await nora.seen('Waiting for their yes')), `Nora still waits at ${nora.path()}`);
    await sam.tap(sam.button('Close'), 'Close');
    expect(await waitFor(async () => /Priya scanned your code/.test(await popupText(sam))), 'the second question did not come');
    await sleep(1000); // its buttons rest for a moment (ASK_SETTLE_MS)
    await sam.tap(sam.button('Not now'), 'Not now');
    expect(await sam.waitGone('Priya scanned your code'), 'the question stays');
    await sleep(5000);
    expect(await priya.seen('Waiting for their yes'), 'Priya can tell');
    return `at ${nora.path()}`;
  });

  await R.check('link: the next ask waits for its own yes, whatever became of the last one', async () => {
    await nora.goto(`/c/${await tokenOf(priya)}`, { ready: () => nora.button('Connect').count() });
    await nora.tap(nora.button('Connect'), 'Connect');
    expect(await nora.waitSeen('Waiting for their yes'), (await nora.bodyText()).slice(0, 160));
    await sleep(5000);
    expect(await nora.seen('Waiting for their yes'), `it did not wait: ${(await nora.bodyText()).slice(0, 160)}`);
    expect(await priya.waitSeen('Nora scanned your code'), 'Priya is not asked');
    await sleep(1000);
    await priya.tap(priya.page.getByRole('dialog').getByRole('button', { name: 'Connect', exact: true }), 'Connect');
    expect(await nora.waitSeen("You're connected with Priya"), 'no celebration for Nora');
    expect(await priya.waitSeen("You're connected with Nora"), 'no celebration for Priya');
  });

  await R.check('link: someone I know already needs no asking', async () => {
    await nora.tap(nora.button('Close'), 'Close');
    await nora.goto(`/c/${await tokenOf(sam)}`, { ready: () => nora.button('Connect').count() });
    await nora.tap(nora.button('Connect'), 'Connect');
    expect(await nora.waitSeen("You're already connected with Sam"), (await nora.bodyText()).slice(0, 160));
    await R.shot(nora.page, 'link-already');
  });

  await R.check('link: a code that is over still ends well after joining', async () => {
    const token = await tokenOf(sam);
    await nora.rpc('claim_qr_token', { p_token: token });
    const lee = await stranger('Lee');
    await lee.goto(`/c/${token}`, { ready: () => lee.seen('You scanned a meshfolk code.') });
    await sleep(800);
    await R.shot(lee.page, 'join-over');
    await join(lee);
    expect(await lee.waitSeen("You're in."), `at ${lee.path()}: ${(await lee.bodyText()).slice(0, 160)}`);
    expect(await lee.seen('Now let them scan your code.'), 'no way on');
    expect(!/expired/i.test(await lee.bodyText()), 'it says expired');
    await sleep(3000);
    expect(lee.path() === '/meet' && (await lee.seen('Now let them scan your code.')), `it went on to ${lee.path()}`);
    await R.shot(lee.page, 'arrived');
    await lee.tap(lee.button('Scan'), 'Scan');
    expect(await lee.waitSeen('Camera access is off'), `at ${lee.path()}`);
    await lee.tap(lee.button('Show my code'), 'Show my code');
    await sleep(3000);
    expect(lee.path() === '/meet' && (await lee.seen('Now let them scan your code.')), `after the scanner: ${lee.path()}`);
  });

  await R.check('link: a code from a slow phone still asks, and a question can be reported', async () => {
    const ida = await made('Ida', 2);
    const owner = (await sam.session()).userId;
    await sam.goto('/network');
    const token = await tokenOf(sam);
    await db.query("update public.qr_tokens set created_at = created_at - interval '100 seconds', expires_at = expires_at - interval '100 seconds' where user_id = $1", [owner]);
    await ida.goto(`/c/${token}`, { ready: () => ida.button('Connect').count() });
    await ida.tap(ida.button('Connect'), 'Connect');
    expect(await sam.waitSeen('Ida scanned your code', 20000), 'Sam is not asked');
    await sleep(1000);
    // Closed without an answer: it stays on Network, and comes up again only when it is pressed.
    await sam.tap(sam.button('Close'), 'Close');
    const card = sam.button(/^Ida scanned your code\. /);
    await sam.goto('/network', { ready: () => card.count() });
    await sleep(2500);
    expect((await sam.dialogs()) === 0, 'the closed question came up by itself');
    await sam.tap(card, 'the card on Network');
    expect(await waitFor(async () => /Ida scanned your code/.test(await popupText(sam))), 'the card does not open it');
    await sleep(1000);
    await sam.tap(sam.button('Report Ida'), 'Report Ida');
    await sam.page.getByRole('radio').first().click();
    await R.shot(sam.page, 'ask-report');
    await sam.tap(sam.page.getByRole('dialog').getByRole('button', { name: /^(Send|Report)/ }).last(), 'send the report');
    const reports = async () => (await db.query('select count(*)::int as n from public.reports where reporter_id = $1 and reported_id = $2', [owner, (await ida.session()).userId])).rows[0].n;
    expect(await waitFor(async () => (await reports()) === 1), 'no report');
    await sleep(3000);
    expect(!(await sam.seen('Ida scanned your code')), 'the question is still open');
    expect(await ida.seen('Waiting for their yes'), 'Ida can tell');
  });

  await R.check('link: sign-out forgets the code', async () => {
    const max = await made('Max', 4);
    await max.goto(`/c/${await tokenOf(sam)}`, { ready: () => max.button('Connect').count() });
    const kept = () => max.page.evaluate(() => Object.keys(localStorage).some((k) => k.includes('pending-connect')));
    expect(await waitFor(kept), 'nothing was kept');
    await max.tap(max.button('Connect'), 'Connect');
    expect(await max.waitSeen('Waiting for their yes'), 'no waiting state');
    await max.goto('/settings', { ready: () => max.button('Sign out').count() });
    await max.tap(max.button('Sign out'), 'Sign out');
    const sure = max.page.getByRole('dialog').getByRole('button', { name: 'Sign out', exact: true });
    if (await waitFor(async () => (await sure.count()) > 0, { timeout: 3000 })) await max.tap(sure, 'Sign out');
    expect(await waitFor(() => max.path() === '/sign-in' || max.path() === '/', { timeout: 20000 }), `at ${max.path()}`);
    expect(await waitFor(async () => !(await kept()), { timeout: 5000 }), 'the code is still kept');
  });
}

if (part('bump')) {
  const phone = async (name, avatar) => {
    const p = await made(name, avatar);
    await p.ctx.addInitScript(() => localStorage.setItem('meshfolk-dev:bump', '1'));
    await p.goto('/meet', { ready: () => p.button('Bump phones to connect').count() });
    return p;
  };
  const jolt = async (p) => {
    const box = await p.role('button', /^Bump/).first().boundingBox();
    await p.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await p.page.mouse.down();
    await sleep(700);
    await p.page.mouse.up();
  };
  const picture = (p) => p.page.getByRole('dialog').getByRole('img').first().getAttribute('aria-label');
  /** Both arm, both jolt, both see the question. */
  const bump = async (a, b) => {
    for (const p of [a, b]) await p.tap(p.button('Bump phones to connect'), 'Bump');
    await sleep(700);
    await Promise.all([jolt(a), jolt(b)]);
    for (const p of [a, b]) expect(await p.waitSeen('Same on both phones?', 8000), `${p.name} sees no picture`);
    const [one, two] = [await picture(a), await picture(b)];
    expect(one === two, `${one} on one phone, ${two} on the other`);
    return one;
  };
  const [ada, bo] = [await phone('Ada', 3), await phone('Bo', 5)];

  await R.check('bump: "Different" on one phone ends it on both, and nobody is connected', async () => {
    const seen = await bump(ada, bo);
    await sleep(600);
    await R.shot(ada.page, 'sign');
    await ada.tap(ada.button('Different'), 'Different');
    for (const p of [ada, bo]) expect(await p.waitSeen('No match this time. Try again, or scan.'), `${p.name} is not told`);
    await R.shot(bo.page, 'different');
    expect((await ada.rpc('get_network')).body.length === 0, 'they are connected');
    return seen;
  });

  await R.check('bump: a yes can be taken back with X while the other phone has not said it', async () => {
    await bump(ada, bo);
    await ada.tap(ada.button('Same picture'), 'Same picture');
    expect(await ada.waitSeen('Waiting for them to press it too.'), 'no word while waiting');
    await ada.tap(ada.page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }), 'Close');
    for (const p of [ada, bo]) expect(await p.waitSeen('No match this time. Try again, or scan.', 5000), `${p.name} is not told`);
    expect((await ada.rpc('get_network')).body.length === 0, 'they are connected');
  });

  await R.check('bump: "Same picture" on both connects them', async () => {
    const seen = await bump(ada, bo);
    await ada.tap(ada.button('Same picture'), 'Same picture');
    expect(await ada.waitSeen('Waiting for them to press it too.'), 'no word while waiting');
    expect((await ada.rpc('get_network')).body.length === 0, 'one yes was enough');
    await R.shot(ada.page, 'same');
    await bo.tap(bo.button('Same picture'), 'Same picture');
    expect(await ada.waitSeen("You're connected with Bo"), 'no celebration for Ada');
    expect(await bo.waitSeen("You're connected with Ada"), 'no celebration for Bo');
    return seen;
  });

  await R.check('bump: a line about them is kept without Save, and only Cancel throws it away', async () => {
    const note = async (p) => (await p.rpc('get_network')).body[0]?.note ?? null;
    const write = async (p, words) => {
      await p.tap(p.role('button', /^Where did you meet\?/), 'Where did you meet?');
      await p.page.keyboard.type(words);
    };
    await sleep(1500);
    await write(ada, 'Design night, by the coffee');
    await R.shot(ada.page, 'line');
    await ada.tap(ada.role('button', /^Say hello/), 'Say hello');
    expect(await waitFor(async () => (await note(ada)) === 'Design night, by the coffee'), `"Say hello" kept ${await note(ada)}`);
    await write(bo, 'Not this');
    await bo.tap(bo.button('Cancel'), 'Cancel');
    await write(bo, 'At the bike stand');
    await bo.page.getByRole('dialog').getByRole('button', { name: 'Close', exact: true }).click();
    expect(await waitFor(async () => (await note(bo)) === 'At the bike stand'), `X kept ${await note(bo)}`);
  });
}

if (part('scan')) {
  const QR = createRequire(path.join(repoRoot, 'package.json'))('qrcode');
  const agrim = await known('Agrim', { camera: true });
  const [fay, gus] = [await made('Fay', 0), await made('Gus', 7)];
  const show = async (p) => writeY4m(cam, p ? await QR.toBuffer(`${base}/c/${await tokenOf(p)}`, { width: 360, margin: 2 }) : null);
  // Chromium reads the fake camera's file when the camera starts: a new picture needs a new page.
  const point = async (p) => {
    await show(p);
    await agrim.goto('/meet/scan', { ready: () => videoOn(agrim) });
  };

  const card = async (title) => {
    if (await agrim.waitSeen(title, 20000)) return;
    await R.shot(agrim.page, 'no-card');
    throw new Error(`no card "${title}": ${(await agrim.bodyText()).slice(0, 200)}`);
  };

  await R.check('scan: two people in a row, the camera open', async () => {
    for (const p of [fay, gus]) {
      await point(p);
      await card(`You're connected with ${p.name}`);
      expect(await p.waitSeen("You're connected with Agrim"), `${p.name} sees nothing`);
      await sleep(900);
      await R.shot(agrim.page, `card-${p.label}`);
      expect(agrim.path() === '/meet/scan' && (await videoOn(agrim)), 'the camera closed');
      expect((await agrim.page.getByRole('dialog').filter({ visible: true }).count()) === 0, 'a popup came over the camera');
      await agrim.tap(agrim.button('Next person'), 'Next person');
      expect(await agrim.waitSeen('Point at their code.'), 'not ready for the next one');
      await p.tap(p.button('Close'), 'Close');
    }
  });

  await R.check('scan: under the chat that "Say hello" opens, the camera is off; back on Scan it goes on', async () => {
    const hal = await made('Hal', 3);
    await point(hal);
    await card("You're connected with Hal");
    await agrim.tap(agrim.page.getByRole('button', { name: 'Say hello to Hal' }), 'Say hello');
    expect(await waitFor(() => agrim.path().startsWith('/chat/'), { timeout: 15000 }), `at ${agrim.path()}`);
    await sleep(1000);
    expect((await agrim.page.locator('video').count()) === 0, 'the camera runs under the chat');
    await agrim.page.goBack();
    expect(await waitFor(() => agrim.path() === '/meet/scan' && videoOn(agrim), { timeout: 15000 }), `no camera back at ${agrim.path()}`);
    expect(await agrim.waitSeen('Point at their code.'), 'not ready for the next one');
  });

  await R.check('scan: the code connected us and the answer got lost: Connected comes up, never "expired"', async () => {
    const ivy = await made('Ivy', 2);
    await show(ivy);
    // The server hears the call; the phone hears nothing back.
    await agrim.page.route('**/rpc/redeem_qr_token', async (route) => {
      await route.fetch();
      await sleep(1500);
      await route.abort();
    });
    await agrim.goto('/meet/scan', { ready: () => videoOn(agrim) });
    await card("You're connected with Ivy");
    await sleep(2500);
    await R.shot(agrim.page, 'answer-lost');
    const open = await agrim.page.getByRole('dialog').filter({ visible: true }).count();
    expect(open === 1, `${open} popups are open`);
    expect(!/offline|expired/i.test(await agrim.bodyText()), 'it says that the code did not work');
    await agrim.page.unroute('**/rpc/redeem_qr_token');
    await agrim.closePopups();
  });

  await R.check('scan: two people scan my code, I close both popups, and a reload brings neither back', async () => {
    const jo = await made('Jo', 5);
    await jo.goto('/meet', { ready: () => jo.seen(/^New code in/) });
    // The line goes right after the news: asking who it is fails once.
    let failed = false;
    await jo.page.route('**/rpc/get_profile', (route) => {
      if (failed) return route.continue();
      failed = true;
      return route.abort();
    });
    for (const p of [fay, gus]) {
      const { body } = await p.rpc('redeem_qr_token', { p_token: await tokenOf(jo) });
      expect(body?.outcome === 'connected', JSON.stringify(body));
      expect(await jo.waitSeen(`You're connected with ${p.name}`), `no popup for ${p.name}`);
      expect(await p.waitSeen("You're connected with Jo"), `no popup on the phone of ${p.name}`);
      await sleep(600);
      await jo.closePopups();
      await p.closePopups();
    }
    await jo.goto('/meet', { ready: () => jo.seen(/^New code in/) });
    await sleep(3500);
    expect((await jo.page.getByRole('dialog').filter({ visible: true }).count()) === 0, `again: ${(await jo.bodyText()).slice(0, 80)}`);
  });

  await R.check('scan: the code of another app is named, and the way to my code stays', async () => {
    writeY4m(cam, await QR.toBuffer('https://example.com/menu', { width: 360, margin: 2 }));
    await agrim.goto('/meet/scan', { ready: () => videoOn(agrim) });
    expect(await agrim.waitSeen("That's not a meshfolk code.", 10000), 'nothing says so');
    await R.shot(agrim.page, 'foreign');
    expect((await agrim.button('Show my code').count()) === 1, 'no way to my code');
    expect((await agrim.page.getByRole('dialog').filter({ visible: true }).count()) === 0, 'a popup came over the camera');
  });

  await R.check('scan: without the camera a browser is told where to look, and my code is one press away', async () => {
    const p = await new Person({ browser, base, env, name: 'Gus' }).open(await gus.ctx.storageState());
    people.push(p);
    await p.goto('/meet/scan', { ready: () => p.seen('Camera access is off') });
    await sleep(500);
    await R.shot(p.page, 'camera-off');
    expect((await p.button('Try again').count()) === 1 && (await p.button('Open Settings').count()) === 0, 'a browser has no Settings to open');
    await p.tap(p.button('Show my code'), 'Show my code');
    expect(await p.waitSeen(/^New code in/), `at ${p.path()}`);
    await p.ctx.close();
  });

  await R.check('scan: days later, "Good to see you again" with the day, on both', async () => {
    const ids = [(await agrim.session()).userId, (await fay.session()).userId];
    await db.query("update public.meetings set met_at = met_at - interval '3 days' where user_low = any($1) and user_high = any($1)", [ids]);
    await db.query("update public.connections set created_at = created_at - interval '3 days' where user_a = any($1) and user_b = any($1)", [ids]);
    await point(fay);
    await card('Good to see you again');
    expect(await agrim.waitSeen(/^You last met Fay on /, 3000), 'the card has no day');
    expect(await fay.waitSeen('Good to see you again'), 'Fay sees nothing');
    expect(await fay.waitSeen(/^You last met Agrim on /, 3000), 'her popup has no day');
    await sleep(700);
    await R.shot(agrim.page, 'again-card');
    await R.shot(fay.page, 'again');
  });
}

if (part('meet')) {
  const viewer = await made('Wilhelmina', 6);
  const state = await viewer.ctx.storageState();
  await R.check('meet: Scan above the tab bar at every size, light and dark', async () => {
    const notes = [];
    for (const [w, h, dark, big, bump] of [
      [320, 568, false, 1, false], [320, 568, true, 1, true], [375, 667, true, 1, true],
      [390, 844, false, 1, true], [390, 844, true, 1, false], [390, 844, false, 2, true], [320, 568, false, 2, true],
    ]) {
      const p = await new Person({ browser, base, env, name: 'Wilhelmina', viewport: { width: w, height: h }, dark }).open(state);
      people.push(p);
      if (bump) await p.ctx.addInitScript(() => localStorage.setItem('meshfolk-dev:bump', '1'));
      if (big !== 1) await p.ctx.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = `${16 * s}px`)), big);
      const code = p.page.getByRole('img', { name: 'Your meshfolk code' }).filter({ visible: true }).first();
      await p.goto('/meet', { ready: () => code.count() });
      await skipTour(p, { timeout: 1500 });
      await sleep(900);
      const name = `${w}x${h}${dark ? ' dark' : ''}${big === 2 ? ' 200%' : ''}${bump ? ' bump' : ''}`;
      const scan = await p.button('Scan').first().boundingBox();
      const bar = await p.page.getByRole('tablist').first().boundingBox();
      const before = await code.boundingBox();
      expect((await wide(p)) <= 0, `${name}: it sticks out sideways`);
      expect(before && bar && before.y >= 0 && before.y + before.height <= bar.y, `${name}: the code goes under the tab bar`);
      if (big === 1) {
        expect(scan.y + scan.height <= bar.y, `${name}: Scan is under the tab bar`);
        expect(before.y + before.height <= scan.y, `${name}: the code goes under Scan`);
      } else {
        await p.page.mouse.move(w / 2, h / 3);
        await p.page.mouse.wheel(0, 2000);
        await sleep(500);
        const reached = await p.button('Scan').first().boundingBox();
        expect(reached.y + reached.height <= bar.y, `${name}: Scan cannot be reached`);
        await p.page.mouse.wheel(0, -2000);
        await sleep(300);
      }
      if (bump) {
        await p.tap(p.button('Bump phones to connect'), 'Bump');
        await sleep(400);
        const after = await code.boundingBox();
        if (big === 1) expect(Math.abs(after.y - before.y) < 1 && Math.abs(after.width - before.width) < 1, `${name}: the code moved when Bump was armed`);
      }
      await R.shot(p.page, `meet-${name.replace(/[ %]/g, '-')}`);
      notes.push(`${name}: ${Math.round(before.width)}`);
      await p.ctx.close();
    }
    return notes.join(', ');
  });
}

for (const p of people) for (const line of p.logs.filter((l) => /pageerror/.test(l))) R.record(`no script error: ${p.name}`, false, line);
await browser.close();
await db.end();
process.exit(R.finish() ? 0 : 1);
