// The Network tab, in a real browser: the empty start, the map of my people, one next step, the
// search, and the asks I keep.
//
//   node tests/e2e/network.mjs [--base=http://localhost:8081] [--out=<dir>]
//
// World nethome (--demo=accepted: Agrim met Sam, Dev, Noor and Kai; Sam introduced him to Priya; Dev
// knows Jun and Lena, two product designers) and world netempty (nobody has met anybody).
//
// empty    One scene, "Show my code", and an ask written down before I have met anyone.
// first    Sam meets me: he stands on the map at once, with what he can help with.
// step     Sam may be able to help with the ask I kept: one step, that says so without a word of the
//          ask. It leads to the ask and to asking Sam, words kept. Yesterday's meeting, put away for
//          good with its X; with the keyboard, the focus goes to "All people".
// kept     "Stop looking" is asked once, then the ask is gone here and on the server.
// search   A name finds that person first, from the device. "2 people can help" through Dev, and
//          nothing his browser receives says who they are. One letter is never searched, two are.
//          One sentence for a screen reader. A slow answer moves none of my own people.
// nobody   "Ask someone anyway" takes the words along. "Keep looking" keeps them, says until when.
// offline  My own people are found without a network, and the rest is said in one line.
// threads  Two people I introduced are joined on the map, and said by the picture. It draws itself
//          once, and not behind a popup.
// look     390x844 and 320x568, light and dark, and 200% text, with a step and without: nobody on the
//          map is under the bar, the step or "All people", and nobody moves when a step comes.
//
// Prints one line per check, saves numbered screenshots and results.json into --out, exits 1 if a
// check failed. Needs the app at --base (`npm run web`), the local Supabase stack and Chromium.
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright';

import { asAdmin, call, meet, session } from './lib/asks.mjs';
import { parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { signIn } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const R = createReport(path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-network-${Date.now().toString(36)}`))));
const env = readEnv();
const PASSWORD = 'meshfolk-dev';
const seed = (world, mode) => execSync(`npm --prefix tests/backend run seed -- --world=${world} ${mode}`, { cwd: repoRoot, stdio: 'pipe' });
const mail = (world, name) => `${world}.${name.toLowerCase()}@meshfolk.test`;

seed('nethome', '--demo=accepted');
seed('netempty', '');
// The seed leaves the asks that were kept and the steps that were put away.
const forget = async (world) => {
  const rows = await asAdmin(async (db) => (await db.query('select id from auth.users where email like $1', [`${world}.%`])).rows);
  await asAdmin(async (db) => {
    await db.query('set local session_replication_role = origin');
    await db.query('delete from public.kept_asks where user_id = any($1)', [rows.map((r) => r.id)]);
    await db.query('delete from public.step_dismissals where user_id = any($1)', [rows.map((r) => r.id)]);
  });
};
await forget('nethome');
await forget('netempty');

const browser = await chromium.launch();
const person = async (name, world, options = {}) => {
  const p = await new Person({ browser, base, env, name, email: mail(world, name), password: PASSWORD, scale: 1, ...options }).open();
  await signIn(p);
  expect(await waitFor(() => p.path() === '/network', { timeout: 30000 }), `${name} did not reach Network`);
  return p;
};
const BAR = 'Search your network';
const bar = (page) => page.getByLabel(BAR, { exact: true }).filter({ visible: true });
const spoken = (page) => page.locator('[role=status], [role=alert], [aria-live]').evaluateAll((els) => els.map((e) => e.textContent).filter(Boolean));
/** The places of everybody on the map, by name. */
const faces = (page) =>
  page.getByTestId('network-bloom').getByRole('button').evaluateAll((els) =>
    Object.fromEntries(els.map((e) => [e.getAttribute('aria-label').split('.')[0], e.getBoundingClientRect().toJSON()])));

/** The daily look at what is kept, the wait before it is told, and the telling, all now. */
async function dayPasses(userId) {
  await asAdmin(async (db) => {
    await db.query('set local session_replication_role = origin');
    await db.query(`update public.profiles set time_zone = $2 where id = $1`, [userId, noonZone()]);
    await db.query(`update public.kept_asks set checked_at = checked_at - interval '25 hours' where user_id = $1`, [userId]);
    await db.query('select private.check_kept_asks()');
    await db.query(`update public.kept_ask_finds set due_at = now() - interval '1 minute' where owner_id = $1 and due_at is not null and told_at is null`, [userId]);
    await db.query('select private.tell_kept_asks()');
  });
}
/** A time zone where it is noon: nothing is told at night. */
function noonZone() {
  const offset = ((12 - new Date().getUTCHours() + 36) % 24) - 12;
  return offset === 0 ? 'UTC' : `Etc/GMT${offset > 0 ? '-' : '+'}${Math.abs(offset)}`;
}

// ── A new person ─────────────────────────────────────────────────────────────────────────────────
const SCENE = 'Your people show up here once you meet';
const WANT = 'Someone who knows product design';
const ada = await person('Agrim', 'netempty');
const sam = await session(env, mail('netempty', 'Sam'), PASSWORD);
const adaSession = await session(env, mail('netempty', 'Agrim'), PASSWORD);

await R.check('empty: one scene, my code, and an ask that can already wait', async () => {
  expect(await ada.waitSeen(SCENE), (await ada.bodyText()).slice(0, 200));
  await sleep(600);
  await R.shot(ada.page, 'empty');
  await ada.tap(ada.button('Show my code'), 'Show my code');
  expect(await waitFor(() => ada.path() === '/meet'), `at ${ada.path()}`);
  await ada.goto('/network', { ready: () => ada.seen(SCENE) });
  await ada.tap(ada.button("Write down what you're looking for"), 'Write down');
  const popup = ada.page.getByRole('dialog');
  const save = popup.getByRole('button', { name: 'Start looking', exact: true });
  expect(await save.isDisabled(), 'nothing can be kept without words');
  await popup.getByRole('textbox').fill(WANT);
  await sleep(500);
  await R.shot(ada.page, 'empty-write');
  await ada.tap(save, 'Start looking');
  expect(await ada.waitSeen('Kept. You hear when someone may be able to help.'), 'nothing says that it is kept');
  expect(await waitFor(() => ada.button('Asks you keep').count()), 'no way back to it');
  await R.shot(ada.page, 'empty-kept');
  const kept = (await ada.rpc('get_kept_asks')).body;
  expect(kept.length === 1 && kept[0].message === WANT, JSON.stringify(kept));
});

await R.check('first: Sam meets me, and stands on the map with what he can help with', async () => {
  await meet(env, adaSession, sam);
  const map = await waitFor(async () => (await ada.page.getByTestId('network-bloom').count()) && ada.button('Sam. Product design, Branding').count(), { timeout: 20000 });
  expect(map, (await ada.bodyText()).slice(0, 200));
  await ada.closePopups();
  await sleep(900);
  await R.shot(ada.page, 'first-person');
});

await R.check('step: Sam may be able to help, without a word of the ask', async () => {
  await dayPasses(adaSession.userId);
  const found = 'Sam may be able to help. See the ask';
  const step = await waitFor(async () => (await ada.seen('Sam may be able to help')) && (await ada.seen('See the ask')) && ada.button(found).count(), { timeout: 20000 });
  expect(step, `no step; the server says ${JSON.stringify((await ada.rpc('get_next_step')).body)}`);
  expect(!(await ada.bodyText()).includes(WANT), 'the words of the ask are on the map');
  // "Kept." stands in the row's place for 8 seconds, on no face; then the step is there.
  expect(await waitFor(async () => (await ada.page.getByText(/^Kept\./).count()) === 0, { timeout: 15000 }), 'the toast stays');
  await sleep(500);
  await R.shot(ada.page, 'step-found');
  await ada.tap(ada.button(found), 'See the ask');
  expect(await waitFor(() => ada.path() === '/asks'), `at ${ada.path()}`);
  expect((await ada.waitSeen(WANT)) && (await ada.waitSeen('Sam may be able to help')), (await ada.bodyText()).slice(0, 200));
  await sleep(500);
  await R.shot(ada.page, 'kept-found');
  await ada.tap(ada.button('Ask Sam'), 'Ask Sam');
  const field = ada.page.getByRole('dialog').getByRole('textbox').first();
  expect((await field.inputValue()).includes('product design'), `the words are not there: ${await field.inputValue()}`);
  await sleep(500);
  await R.shot(ada.page, 'kept-ask-sam');
  await ada.closePopups();
});

await R.check('kept: "Stop looking" is asked once, then it is gone', async () => {
  await ada.tap(ada.button(/^Stop looking/), 'Stop looking');
  await ada.tap(ada.page.getByRole('dialog').getByRole('button', { name: 'Stop looking', exact: true }), 'Stop looking, confirmed');
  expect(await ada.waitSeen('Looking for help?'), 'not the empty page');
  expect((await ada.rpc('get_kept_asks')).body.length === 0, 'the server still has it');
  await sleep(500);
  await R.shot(ada.page, 'kept-empty');
  await ada.tap(ada.button('Back to Network'), 'Back');
  expect(await waitFor(() => ada.path() === '/network'), `at ${ada.path()}`);
  expect(await waitFor(async () => !(await ada.seen('Sam may be able to help'))), 'the step is still there');
});

await R.check('step: yesterday\'s meeting, put away for good', async () => {
  await asAdmin((db) => db.query(
    `update public.connections c set created_at = (((now() at time zone p.time_zone)::date - 1) + time '12:00') at time zone p.time_zone
       from public.profiles p where p.id = $1 and $1 in (c.user_a, c.user_b)`, [adaSession.userId]));
  await ada.goto('/network', { ready: () => ada.seen('You met Sam yesterday') });
  await sleep(700);
  await R.shot(ada.page, 'step-met');
  await ada.tap(ada.button('You met Sam yesterday. Write a line'), 'Write a line');
  expect(await waitFor(() => ada.path().startsWith('/person/')), `at ${ada.path()}`);
  await ada.goto('/network', { ready: () => ada.seen('You met Sam yesterday') });
  await ada.button('Dismiss').focus();
  await ada.page.keyboard.press('Enter');
  expect(await ada.waitGone('You met Sam yesterday'), 'it stays');
  await sleep(800);
  const focus = await ada.page.evaluate(() => document.activeElement?.textContent);
  expect(focus === 'All people', `the focus is on ${focus || 'nothing'}`);
  await ada.goto('/network', { ready: () => ada.button(/^Sam\b/).count() });
  await sleep(2500);
  expect(!(await ada.seen('You met Sam yesterday')), 'it came back');
});
await ada.close();

// ── A network ────────────────────────────────────────────────────────────────────────────────────
const agrim = await person('Agrim', 'nethome', { record: true });
const page = agrim.page;
const as = Object.fromEntries(await Promise.all(['agrim', 'sam', 'dev'].map(async (n) => [n, await session(env, mail('nethome', n), PASSWORD)])));
const type = async (words) => {
  await bar(page).click();
  await bar(page).fill(words);
};
const answered = (words) => waitFor(async () => (await spoken(page)).some((line) => line.includes(words)), { timeout: 12000 });

await R.check('search: a name finds that person first', async () => {
  await agrim.goto('/network', { ready: () => agrim.button(/^Dev\b/).count() });
  await bar(page).click();
  expect(await agrim.waitSeen('Someone who knows fundraising'), 'no examples');
  await sleep(500);
  await R.shot(page, 'search-open');
  const before = agrim.received.length;
  await bar(page).fill('Sam');
  expect(await waitFor(() => agrim.button('Message Sam').count(), { timeout: 400, step: 40 }), 'not at once');
  expect(!agrim.received.slice(before).some((r) => r.url.includes('search_network')), 'it waited for the server');
  await sleep(900);
  await R.shot(page, 'search-name');
});

await R.check('search: "2 people can help" through Dev, and never who', async () => {
  await type('product design');
  expect(await agrim.waitSeen('2 people can help'), (await agrim.bodyText()).slice(0, 300));
  expect((await agrim.seen('Already connected')) && (await agrim.seen('Through your connections')), 'a heading is missing');
  expect(await answered('Dev knows 2 people who can help.'), `said: ${JSON.stringify(await spoken(page))}`);
  await sleep(500);
  await R.shot(page, 'search-through');
  const leak = agrim.received.find((r) => /\b(Jun|Lena)\b/.test(r.body));
  expect(!leak, `${leak?.url} names somebody he has not met`);
  await agrim.tap(agrim.button('Ask Dev'), 'Ask Dev');
  expect(await waitFor(async () => (await agrim.dialogs()) === 1), 'no popup to ask in');
  await agrim.closePopups();
  expect((await bar(page).inputValue()) === 'product design', 'the search is gone');
  return (await spoken(page)).join(' | ');
});

await R.check('search: a slow answer comes under my own people, and moves none of them', async () => {
  await type('');
  await page.route(/rpc\/search_network/, async (r) => {
    if (r.request().method() !== 'OPTIONS') await sleep(1500);
    await r.continue();
  });
  const top = async () => (await agrim.button('Message Sam').boundingBox())?.y;
  await type('design');
  expect(await waitFor(() => agrim.button('Message Sam').count(), { timeout: 1200, step: 40 }), 'Sam is not there at once');
  await sleep(300);
  const before = await top();
  await R.shot(page, 'search-slow');
  expect(await agrim.waitSeen('2 people can help'), (await agrim.bodyText()).slice(0, 300));
  await sleep(500);
  await R.shot(page, 'search-slow-answered');
  const after = await top();
  await page.unroute(/rpc\/search_network/);
  expect(before === after, `"Message Sam" went from y ${before} to ${after}`);
});

await R.check('search: one letter is never sent, two are after a pause', async () => {
  const sent = () => agrim.received.filter((r) => r.url.includes('search_network')).length;
  const none = sent();
  await type('u');
  await sleep(1800);
  expect(sent() === none, 'one letter was searched');
  await type('ui');
  expect(await waitFor(() => sent() > none, { timeout: 4000 }), 'two letters were not');
});

await R.check('nobody: my words go along to somebody I choose, or are kept', async () => {
  const words = 'Who has tamed a zebra?';
  await type(words);
  expect(await agrim.waitSeen('No one matches yet'), (await agrim.bodyText()).slice(0, 200));
  await sleep(500);
  await R.shot(page, 'nobody');
  await agrim.tap(agrim.button('Ask someone anyway'), 'Ask someone anyway');
  expect(await waitFor(() => agrim.path() === '/ask'), `at ${agrim.path()}`);
  expect(await agrim.waitSeen(words, 15000, { exact: false }), 'the words are gone');
  await sleep(500);
  await R.shot(page, 'nobody-ask');
  await page.goBack();
  expect(await waitFor(() => agrim.button('Keep looking').count()), 'the search is gone');
  await agrim.tap(agrim.button('Keep looking'), 'Keep looking');
  expect(await waitFor(async () => /Kept until \w+ \d+/.test(await agrim.bodyText())), 'it does not say until when');
  await sleep(500);
  await R.shot(page, 'nobody-kept');
  await agrim.tap(agrim.button('Asks you keep'), 'Asks you keep');
  expect(await agrim.waitSeen(words), `at ${agrim.path()}`);
  await agrim.tap(agrim.button('Back to Network'), 'Back');
  await agrim.tap(agrim.button('Cancel'), 'Cancel');
  await bar(page).click();
  expect(await waitFor(() => agrim.button('Asks you keep').count()), 'no way to it from the open bar');
  await sleep(500);
  await R.shot(page, 'search-open-kept');
  await agrim.tap(agrim.button('Cancel'), 'Cancel');
});

await R.check('offline: my own people are found, and the rest is said', async () => {
  await agrim.ctx.setOffline(true);
  await type('Noor');
  expect(await waitFor(() => agrim.button('Message Noor').count(), { timeout: 3000 }), 'Noor is not found');
  await sleep(1500);
  await R.shot(page, 'search-offline');
  const said = await agrim.bodyText();
  expect(/offline/i.test(said), `nothing says so: ${said.slice(0, 200)}`);
  await agrim.ctx.setOffline(false);
  await agrim.tap(agrim.button('Cancel'), 'Cancel');
});

await R.check('threads: two people I introduced are joined, and it is said', async () => {
  const [a, b] = [as.sam.userId, as.dev.userId];
  const offer = await call(env, as.agrim, 'introduce_two', { p_a: a, p_b: b, p_note_a: 'You draw what the other one builds.', p_note_b: 'You build what the other one draws.' });
  const id = offer.id ?? offer;
  for (const who of [as.sam, as.dev]) await call(env, who, 'answer_introduction', { p_id: id, p_yes: true });
  const art = () => page.getByRole('img', { name: /A thread joins (Sam and Dev|Dev and Sam)\./ });
  const remembered = () => page.evaluate(() => localStorage.getItem('meshfolk-local:threads-seen'));
  // "Sam and Dev both said yes" comes over the map first.
  expect(await waitFor(async () => (await agrim.dialogs()) === 1, { timeout: 20000 }), 'nobody tells me');
  await sleep(1800);
  expect(!(await remembered()), 'it was drawn behind the popup');
  await agrim.closePopups();
  expect(await waitFor(() => art().count()), 'no thread');
  expect(await waitFor(remembered, { timeout: 5000 }), 'it would draw itself again');
  await R.shot(page, 'thread');
});

// ── How it looks ─────────────────────────────────────────────────────────────────────────────────
await R.check('look: nobody under the bar, the step or "All people", and nobody moves', async () => {
  const state = await agrim.ctx.storageState();
  const met = { kind: 'met', ref: '2026-01-02', people: [{ id: as.sam.userId, first_name: 'Sam', avatar: 1 }] };
  for (const [name, width, height, dark, scale] of [
    ['390-light', 390, 844, false, 1],
    ['390-dark', 390, 844, true, 1],
    ['320-light', 320, 568, false, 1],
    ['320-dark', 320, 568, true, 1],
    ['390-200', 390, 844, false, 2],
    ['320-200', 320, 568, false, 2],
  ]) {
    const places = [];
    for (const step of [null, met]) {
      const ctx = await browser.newContext({ storageState: state, viewport: { width, height }, colorScheme: dark ? 'dark' : 'light' });
      if (scale !== 1) await ctx.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = `${16 * s}px`)), scale);
      await ctx.route(/rpc\/get_next_step/, (r) =>
        r.request().method() === 'OPTIONS' ? r.continue() : r.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(step) }));
      const p = await ctx.newPage();
      await p.goto(`${base}/network`, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const label = step ? 'Dismiss' : 'All people';
      await p.getByRole('button', { name: label, exact: true }).filter({ visible: true }).waitFor({ timeout: 40000 });
      await sleep(1200);
      await R.shot(p, `${name}${step ? '-step' : ''}`);
      const at = await faces(p);
      places.push(at);
      const over = [await p.getByTestId('network-search-bar').boundingBox(), await p.getByTestId('network-all-people').boundingBox()];
      if (step) over.push(await p.getByRole('group', { name: /^You met Sam/ }).boundingBox());
      for (const [who, box] of Object.entries(at)) {
        for (const o of over) {
          const apart = box.right <= o.x + 1 || box.left >= o.x + o.width - 1 || box.bottom <= o.y + 1 || box.top >= o.y + o.height - 1;
          expect(apart, `${name}: ${who} is under something at y ${Math.round(o.y)}`);
        }
        expect(box.width > 47.5 && box.height > 47.5, `${name}: ${who} is ${Math.round(box.width)}x${Math.round(box.height)}`);
      }
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      expect(wide <= 0, `${name} sticks out by ${wide}`);
      if (!step) {
        await bar(p).click();
        await sleep(700);
        await R.shot(p, `${name}-open`);
        await bar(p).fill('product design');
        await p.getByText('2 people can help', { exact: true }).waitFor({ timeout: 15000 });
        await sleep(700);
        await R.shot(p, `${name}-results`);
      }
      await ctx.close();
    }
    const [without, withStep] = places;
    // They sway a little by themselves.
    for (const [who, box] of Object.entries(without)) {
      expect(withStep[who] && Math.hypot(withStep[who].x - box.x, withStep[who].y - box.y) < 24, `${name}: ${who} moves when a step comes`);
    }
  }
});

const problems = [ada, agrim].flatMap((p) => p.logs).filter((line) => /pageerror/.test(line));
for (const line of problems) R.note(line);
await browser.close();
process.exit(R.finish() ? 0 : 1);
