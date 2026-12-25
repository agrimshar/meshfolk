// Introduce two people, in a real browser: Agrim introduces Noor and Kai, they both say yes and see
// each other for the first time, and they thank him.
//
//   node tests/e2e/introduce.mjs [--base=http://localhost:8081] [--out=<dir>]
//
// World introduce (--demo=accepted: Agrim met Sam, Dev, Noor and Kai, who have not met each other),
// and two new accounts in it: one with the longest name, one who has met nobody.
//
// ask      From Noor's page: pick, a line to each, what each will see, "Ask them both". A line that is
//          missing or names the other one is said; the lines are there after a reload; without a
//          network nothing is asked and nothing is lost.
// offer    Noor and Kai see Agrim's name and his words. Nothing their browsers receive says who the
//          other one is. Report is in the menu.
// yes      The first yes only waits. The second one opens it: all three see the moment, with Agrim
//          in the picture, once for each account: a second phone does not tell it again.
// thanks   "Thank Agrim" from the group chat, edited; Agrim gets it once, all of its words, and it
//          stands in his private list, which holds only what opened.
// no       "Not now" is asked once and told to nobody. An answer given offline is sent later.
// both     A request and an offer on one screen: one filled button, the offer folded under the request.
// empty    The list and the picker for somebody who has met nobody, and nothing on a page while there
//          is only one connection.
// people   Started from People, with the keyboard alone: focus follows every step, words that only the
//          server refuses come back to their line, and it ends on People.
// find     On a small phone, also with 200% text: a scroll moves the list of people, and the field over it
//          takes a whole name after that (it lost the focus at the first letter).
// look     Screenshots at 390x844 and 320x568, light and dark, and with 200% text; nothing may stick
//          out sideways.
//
// Prints one line per check, saves numbered screenshots and results.json into --out, exits 1 if a
// check failed. Needs the app at --base (`npm run web`), the local Supabase stack and Chromium.
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright';

import { asAdmin, call, meet, session, signUp } from './lib/asks.mjs';
import { parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { signIn } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const R = createReport(path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-introduce-${Date.now().toString(36)}`))));
const env = readEnv();
const WORLD = 'introduce';
const PASSWORD = 'meshfolk-dev';
const LONG = 'Maximiliana-Konstantina-Alexia';

const TO_NOOR = 'You both restore old bikes and argue about paint.';
const TO_KAI = 'You both restore old bikes. Ask about the red one.';
const THANKS = 'Thank you for introducing me to Kai. We are building a tandem.';

execSync(`npm --prefix tests/backend run seed -- --world=${WORLD} --demo=accepted`, { cwd: repoRoot, stdio: 'pipe' });
// The accounts the seed does not know, from an earlier run. Triggers on (asAdmin turns them off), so
// everything of theirs goes with them.
await asAdmin(async (db) => {
  await db.query('set local session_replication_role = origin');
  await db.query('delete from auth.users where email = any($1)', [[`${WORLD}.long@meshfolk.test`, `${WORLD}.new@meshfolk.test`]]);
});
const mail = (name) => `${WORLD}.${name.toLowerCase()}@meshfolk.test`;
const as = Object.fromEntries(await Promise.all(['agrim', 'sam', 'dev', 'noor', 'kai'].map(async (n) => [n, await session(env, mail(n), PASSWORD)])));
const id = Object.fromEntries(Object.entries(as).map(([n, s]) => [n, s.userId]));

const browser = await chromium.launch();
async function person(name, options = {}) {
  const p = await new Person({ browser, base, env, name, email: mail(name), password: PASSWORD, scale: 1, ...options }).open();
  await signIn(p);
  expect(await waitFor(() => p.path() === '/network', { timeout: 30000 }), `${name} did not reach Network`);
  return p;
}
const agrim = await person('Agrim');
const noor = await person('Noor', { record: true });
const kai = await person('Kai', { record: true, dark: true });

const inbox = (p, ready) => p.goto('/inbox?segment=requests', { ready: () => p.seen(ready) });
const field = (p, label) => p.page.getByLabel(label, { exact: true }).filter({ visible: true });
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const introduceTwo = (a, b, noteA, noteB) => call(env, as.agrim, 'introduce_two', { p_a: id[a], p_b: id[b], p_note_a: noteA, p_note_b: noteB });
const OFFER = 'Agrim thinks you should meet someone';

await R.check('ask: from her page, pick who she should meet', async () => {
  await agrim.goto(`/person/${id.noor}`, { ready: () => agrim.seen('Introduce Noor to someone') });
  await agrim.button('Introduce Noor to someone').scrollIntoViewIfNeeded();
  await R.shot(agrim.page, 'person-entry');
  await agrim.tap(agrim.button('Introduce Noor to someone'), 'Introduce');
  expect(await agrim.waitSeen('Who should Noor meet?'), 'no picker');
  await sleep(500);
  expect(!(await agrim.role('button', /^Noor/).count()), 'Noor is offered to herself');
  expect(!(await agrim.role('button', /^Priya/).count()), 'somebody he has not met is offered');
  await R.shot(agrim.page, 'pick');
  await agrim.tap(agrim.role('button', /^Kai/), 'Kai');
  expect(await agrim.waitSeen('Write a note to each'), 'no lines to write');
});

await R.check('ask: what is missing or gives a name away is said', async () => {
  expect(await agrim.seen('They learn who it is when both say yes. Leave out names and details that give it away.'), 'no hint');
  await agrim.tap(agrim.button('Check what they see'), 'Check');
  expect(await agrim.waitSeen('Write a note to Noor.'), 'an empty line passes');
  await field(agrim, 'Your note to Noor').fill('You and Kai both restore old bikes');
  await field(agrim, 'Your note to Kai').fill(TO_KAI);
  await agrim.tap(agrim.button('Check what they see'), 'Check');
  expect(await agrim.waitSeen("Leave out Kai's name. Noor learns it when both say yes."), 'the name passes');
  await R.shot(agrim.page, 'write-error');
  await field(agrim, 'Your note to Noor').fill(TO_NOOR);
  expect(await agrim.waitGone("Leave out Kai's name. Noor learns it when both say yes."), 'the error stays');
});

await R.check('ask: the lines survive a reload, then exactly what each will see', async () => {
  await sleep(300);
  const at = agrim.page.url().replace(base, '');
  await agrim.goto(at, { ready: () => agrim.seen('Write a note to each') });
  expect(await waitFor(async () => (await field(agrim, 'Your note to Noor').inputValue()) === TO_NOOR), 'the line is gone');
  await R.shot(agrim.page, 'write');
  await agrim.tap(agrim.button('Check what they see'), 'Check');
  expect(await agrim.waitSeen('Noor sees'), 'not what Noor sees');
  expect((await agrim.seen('Kai sees')) && (await agrim.seen(TO_NOOR)) && (await agrim.seen(TO_KAI)), 'something is missing');
  await sleep(500);
  await R.shot(agrim.page, 'see');
});

await R.check('ask: nothing is lost without a network, and one tap asks both', async () => {
  await agrim.ctx.setOffline(true);
  await agrim.tap(agrim.button('Ask them both'), 'Ask them both');
  expect(await agrim.waitSeen("You're offline.", 15000, { exact: false }), 'offline is not said');
  await R.shot(agrim.page, 'see-offline');
  await agrim.ctx.setOffline(false);
  expect(await agrim.waitGone("You're offline.", 8000, { exact: false }), 'it still says offline');
  await agrim.tap(agrim.button('Ask them both'), 'Ask them both');
  expect(await agrim.waitSeen("Asked them both. You'll hear when they both say yes."), 'not said');
  expect(await waitFor(() => agrim.path() === `/person/${id.noor}`), `at ${agrim.path()}`);
  await sleep(400);
  await R.shot(agrim.page, 'asked');
  const made = await call(env, as.agrim, 'get_introductions');
  expect(made.introductions.filter((i) => i.status === 'waiting').length === 1, 'not exactly one');
});

await R.check('ask: the same two are not offered again while it waits', async () => {
  await agrim.goto(`/introduce?with=${id.kai}`, { ready: () => agrim.seen('Who should Kai meet?') });
  expect(await waitFor(() => agrim.text(/^Already asked\. Closes /).count()), 'Noor can be picked again');
  await inbox(agrim, 'You introduced');
  expect(await agrim.seen('Noor and Kai'), 'not in his Inbox');
  await agrim.text('Noor and Kai').scrollIntoViewIfNeeded();
  await R.shot(agrim.page, 'inbox-introducer');
});

await R.check('offer: Agrim, his words, and nothing about the other one', async () => {
  await inbox(noor, OFFER);
  expect((await noor.seen(TO_NOOR)) && (await noor.seen("I'm up for it")) && (await noor.seen('Not now')), 'something is missing');
  await sleep(700);
  await R.shot(noor.page, 'offer');
  await inbox(kai, OFFER);
  await sleep(1000);
  for (const [p, other, name] of [[noor, id.kai, 'Kai'], [kai, id.noor, 'Noor']]) {
    const told = p.received.filter((r) => r.body.includes(other) || new RegExp(`\\b${name}\\b`).test(r.body));
    expect(told.length === 0, `${p.name}'s browser was told: ${told.map((r) => r.url).join(', ')}`);
    expect(!new RegExp(`\\b${name}\\b`).test(await p.bodyText()), `${name} is on ${p.name}'s screen`);
  }
});

await R.check('offer: Report is in the menu', async () => {
  await noor.tap(noor.button("More about Agrim's introduction"), 'More');
  await noor.tap(noor.role('button', /^Report Agrim/), 'Report');
  expect(await noor.waitSeen('What is wrong?'), 'no report');
  await R.shot(noor.page, 'offer-report');
  await noor.closePopups();
  await sleep(500);
});

await R.check('yes: the first one only waits', async () => {
  await kai.tap(kai.button("I'm up for it"), 'yes');
  expect(await kai.waitSeen('Through Agrim'), 'no row');
  expect(await kai.text(/^You're up for it\. Closes /).count(), 'not how it stands');
  await sleep(400);
  await R.shot(kai.page, 'yes-waiting');
  await inbox(agrim, 'Noor and Kai');
  expect(await agrim.text(/^Waiting\. Closes /).count(), 'Agrim is told more');
});

await R.check('yes: the second one lifts the paper, on every phone', async () => {
  // Kai has Reduce Motion on: the face is simply there.
  await kai.page.emulateMedia({ reducedMotion: 'reduce' });
  await noor.tap(noor.button("I'm up for it"), 'yes');
  expect(await noor.waitSeen('Agrim introduced you to Kai'), 'no moment for Noor');
  expect((await noor.seen('Agrim wrote')) && (await noor.seen(TO_NOOR)), 'not in his words');
  for (let i = 0; i < 9; i++) {
    await R.shot(noor.page, `moment-${i}`);
    await sleep(120);
  }
  await sleep(900);
  await R.shot(noor.page, 'moment-end');
  expect(await kai.waitSeen('Agrim introduced you to Noor', 20000), 'no moment for Kai');
  expect((await agrim.waitSeen('Noor and Kai both said yes', 20000)) && (await agrim.seen('You introduced them.')), 'no moment for Agrim');
  await sleep(1800);
  await R.shot(kai.page, 'moment-first-yes');
  await R.shot(agrim.page, 'moment-introducer');
  await kai.closePopups();
  await agrim.closePopups();
  for (const name of ['Noor', 'Kai', 'Agrim']) {
    const again = await person(name);
    await sleep(2500);
    expect((await again.dialogs()) === 0, `${name}'s other phone tells it again`);
    await again.close();
  }
  await noor.tap(noor.button('Say hello to Kai'), 'Say hello');
  expect(await waitFor(() => noor.path().startsWith('/chat/')), `at ${noor.path()}`);
  expect(await noor.waitSeen(TO_NOOR), 'the chat does not hold his line');
  await sleep(600);
  await R.shot(noor.page, 'chat');
  await inbox(noor, 'Requests');
  await sleep(2000);
  expect((await noor.dialogs()) === 0, 'the moment comes twice');
});

await R.check('thanks: from the group chat, in her own words', async () => {
  const [open] = await call(env, as.noor, 'get_open_thanks');
  const chat = `/chat/${open.conversation_id}`;
  await noor.goto(chat, { ready: () => noor.seen(TO_NOOR) });
  await noor.tap(noor.button('More'), 'More');
  await sleep(400);
  await R.shot(noor.page, 'chat-menu');
  await noor.tap(noor.button('Thank Agrim'), 'Thank Agrim');
  const words = field(noor, 'Your message to Agrim. Edit it freely.');
  await words.waitFor();
  expect((await words.inputValue()) === 'Thank you for introducing me to Kai.', await words.inputValue());
  await sleep(500);
  await R.shot(noor.page, 'thank');
  expect(await noor.button('Cancel').count(), 'no way out');
  await words.fill(THANKS);
  await noor.ctx.setOffline(true);
  await noor.tap(noor.button('Send to Agrim'), 'Send');
  expect(await noor.waitSeen("You're offline.", 15000, { exact: false }), 'offline is not said');
  await noor.ctx.setOffline(false);
  expect(await noor.waitGone("You're offline.", 8000, { exact: false }), 'it still says offline');
  expect((await words.inputValue()) === THANKS, 'the words are lost');
  await agrim.goto('/network', { ready: () => agrim.button('All people').count() });
  await noor.tap(noor.button('Send to Agrim'), 'Send');
  for (let i = 0; i < 6; i++) {
    await R.shot(noor.page, `thank-leaves-${i}`);
    await sleep(60);
  }
  expect(await waitFor(async () => (await noor.dialogs()) === 0), 'the popup stays');
  await sleep(600);
  await noor.tap(noor.button('More'), 'More');
  await sleep(500);
  expect(!(await noor.button('Thank Agrim').count()), 'thanked twice');
  await noor.closePopups();
});

await R.check('thanks: Agrim gets them once, in her words', async () => {
  expect(await agrim.waitSeen('Noor wrote to you', 15000), 'no moment');
  expect((await agrim.seen(THANKS)) && (await agrim.seen('You introduced Noor and Kai.')), 'not her words, or not what for');
  await sleep(800);
  await R.shot(agrim.page, 'thanked');
  await agrim.tap(agrim.button('Open chat'), 'Open chat');
  expect(await waitFor(() => agrim.path().startsWith('/chat/')), `at ${agrim.path()}`);
  await agrim.goto('/network', { ready: () => agrim.button('All people').count() });
  await sleep(2000);
  expect((await agrim.dialogs()) === 0, 'it comes twice');
});

await R.check('thanks: they stand in the private list, with no total', async () => {
  await agrim.goto('/network/people', { ready: () => agrim.seen('Introductions you made') });
  await sleep(500);
  await R.shot(agrim.page, 'people-entry');
  await agrim.tap(agrim.button('Introductions you made'), 'Introductions you made');
  expect(await agrim.waitSeen(THANKS), 'no thanks');
  expect((await agrim.seen('Noor wrote')) && (await agrim.seen('Only you see this list.')), 'not whose, or not for whom');
  await sleep(500);
  await R.shot(agrim.page, 'introductions');
  const text = await agrim.bodyText();
  expect(!/waiting|closed|no reply|\b\d+ (introductions|people)/i.test(text), `it says more: ${text.replace(/\s+/g, ' ').slice(0, 300)}`);
});

await R.check('no: asked once, told to nobody', async () => {
  await introduceTwo('noor', 'dev', 'You both keep notebooks about birds.', 'You both keep notebooks about birds.');
  await inbox(noor, OFFER);
  await noor.tap(noor.button('Not now'), 'Not now');
  expect(await noor.waitSeen('Say not now to meeting someone?'), 'not asked');
  await sleep(400);
  await R.shot(noor.page, 'not-now');
  await noor.tap(noor.page.getByRole('dialog').getByRole('button', { name: 'Not now', exact: true }), 'Not now');
  expect(await noor.waitGone(OFFER), 'the card stays');
  await inbox(agrim, 'Noor and Dev');
  expect(await agrim.text(/^Waiting\. Closes /).count(), 'Agrim hears of it');
});

await R.check('no network: the yes is kept and sent later', async () => {
  const dev = await person('Dev');
  await inbox(dev, OFFER);
  await dev.ctx.setOffline(true);
  await dev.tap(dev.button("I'm up for it"), 'yes');
  expect(await dev.waitSeen("Saved. It sends when you're back online."), 'not said');
  await R.shot(dev.page, 'yes-offline');
  await dev.ctx.setOffline(false);
  expect(await waitFor(async () => (await call(env, as.dev, 'get_inbox_introductions')).some((o) => o.answer === 'yes'), { timeout: 30000 }), 'never sent');
  expect(await dev.waitSeen('Through Agrim'), 'not shown as sent');
  await dev.close();
});

await R.check('empty: nobody met, and a page with only one connection', async () => {
  as.new = await signUp(env, mail('new'), PASSWORD, { first_name: 'Ona', tags: ['choir'], avatar: 6 });
  const ona = await person('new');
  await ona.goto('/introductions', { ready: () => ona.seen('Who should meet?') });
  expect(await ona.button('Show my code').count(), 'no way on');
  await sleep(500);
  await R.shot(ona.page, 'empty-nobody');
  await ona.goto('/introduce', { ready: () => ona.seen('Who should meet?') });
  await sleep(500);
  await R.shot(ona.page, 'pick-nobody');
  await meet(env, as.new, as.sam);
  await ona.goto(`/person/${id.sam}`, { ready: () => ona.seen('Your story') });
  expect(!(await ona.seen('Introduce Sam to someone')), 'offered with one connection');
  await meet(env, as.new, as.kai);
  await ona.goto('/introductions', { ready: () => ona.button('Introduce two people').count() });
  await sleep(500);
  await ona.closePopups();
  await R.shot(ona.page, 'empty');
  await ona.tap(ona.button('Introduce two people'), 'Introduce');
  expect(await ona.waitSeen('Who do you want to introduce?'), 'no first pick');
  await ona.tap(ona.role('button', /^Sam/), 'Sam');
  expect(await ona.waitSeen('Who should Sam meet?'), 'no second pick');
  await ona.close();
});

await R.check('people: with the keyboard alone, and refused words come back to their line', async () => {
  const ona = await person('new');
  const focused = () => ona.page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '');
  const at = async (name) => expect(await waitFor(async () => (await focused()) === name, { timeout: 8000 }), `focus is on "${(await focused()).slice(0, 60)}", not on "${name}"`);
  /** Tab until the focus is on `name` (its start), then Enter. */
  const press = async (name) => {
    for (let i = 0; i < 12 && !(await focused()).startsWith(name); i++) await ona.page.keyboard.press('Tab');
    expect((await focused()).startsWith(name), `Tab does not reach ${name}`);
    await ona.page.keyboard.press('Enter');
  };
  await ona.goto('/network/people', { ready: () => ona.button('Introduce two people').count() });
  await ona.closePopups();
  await sleep(500);
  await R.shot(ona.page, 'people-first');
  await press('Introduce two people');
  await at('Who do you want to introduce?');
  await R.shot(ona.page, 'pick-first');
  await press('Sam');
  await at('Who should Sam meet?');
  await press('Kai');
  await at('Write a note to each');
  await ona.page.keyboard.press('Tab');
  await at('Your note to Sam');
  await ona.page.keyboard.type('you both sing, ask kai');
  await press('Use your note to Sam');
  await at('Your note to Kai');
  await press('Check what they see');
  await at('What each will see');
  await press('Ask them both');
  expect(await ona.waitSeen("Leave out Kai's name. Sam learns it when both say yes."), 'the refusal is not at its line');
  await at('Your note to Sam');
  await sleep(300);
  await R.shot(ona.page, 'refused');
  await ona.page.goForward();
  expect(await ona.waitSeen('What each will see'), 'Forward does not work');
  await ona.tap(ona.button('Ask them both'), 'Ask them both, again');
  expect(await waitFor(() => !ona.page.url().includes('see=1')), 'the same words are asked again');
  await field(ona, 'Your note to Sam').fill('You both sing');
  expect(await ona.waitGone("Leave out Kai's name. Sam learns it when both say yes."), 'the refusal stays');
  await press('Check what they see');
  await at('What each will see');
  await press('Ask them both');
  expect(await ona.waitSeen("Asked them both. You'll hear when they both say yes."), 'not said');
  expect(await waitFor(() => ona.path() === '/network/people'), `at ${ona.path()}`);
  // Nothing opened yet, so there is nothing to look back on: it stands in the Inbox.
  expect((await ona.button('Introduce two people').count()) && !(await ona.button('Introductions you made').count()), 'a list with nothing in it is offered');
  await ona.close();
});

await R.check('both: a request comes first, the offer opens under it, one filled button', async () => {
  as.long = await signUp(env, mail('long'), PASSWORD, { first_name: LONG, tags: ['old-bikes'], avatar: 3 });
  id.long = as.long.userId;
  await meet(env, as.long, as.agrim);
  await meet(env, as.long, as.sam);
  await meet(env, as.long, as.dev);
  await call(env, as.long, 'introduce_two', { p_a: id.agrim, p_b: id.sam, p_note_a: 'You both play the accordion, badly and with joy.', p_note_b: 'You both play the accordion.' });
  await call(env, as.dev, 'create_intro_request', { p_mutual: id.agrim, p_message: 'Somebody who can look at my database for an hour.', p_tags: ['postgres'] });
  const offer = `${LONG} thinks you should meet someone`;
  const words = 'You both play the accordion, badly and with joy.';
  // A new browser: nothing kept from before, so both lists come at once.
  const him = await person('Agrim');
  await inbox(him, offer);
  await him.closePopups();
  expect(!(await him.seen("I'm up for it")), 'the offer is not folded');
  // Long enough for whatever moves to have settled: nothing may lie over the row or the card.
  await sleep(1500);
  expect(await him.seen(words), 'the row does not say what it is about');
  await R.shot(him.page, 'both-folded');
  await him.tap(him.text(offer), 'the offer');
  expect(await him.waitSeen("I'm up for it"), 'it does not open');
  await sleep(1500);
  await R.shot(him.page, 'both-open');
  const yes = await him.button("I'm up for it").boundingBox();
  expect(yes && yes.y > 160 && yes.y + yes.height < 844 - 92, `the opened card is not in view: ${JSON.stringify(yes)}`);
  await him.tap(him.button('Not now'), 'Not now');
  await him.tap(him.page.getByRole('dialog').getByRole('button', { name: 'Not now', exact: true }), 'Not now');
  expect(await him.waitGone(offer), 'the offer stays');
  await sleep(900);
  await R.shot(him.page, 'both-answered');
  await him.close();
  const [request] = (await call(env, as.agrim, 'get_inbox')).filter((r) => r.status === 'needs_answer');
  await call(env, as.agrim, 'pass_on_request', { p_request: request.id });
});

await R.check('find: a small phone, also with 200% text: the list moves, and the field takes a whole name', async () => {
  const state = await agrim.ctx.storageState();
  for (const scale of [1, 2]) {
    const ctx = await browser.newContext({ storageState: state, viewport: { width: 320, height: 568 }, reducedMotion: 'reduce' });
    if (scale !== 1) await ctx.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = `${16 * s}px`)), scale);
    const p = await ctx.newPage();
    for (const [name, route, title] of [
      ['introduce', '/introduce', 'Who do you want to introduce?'],
      ['ask', '/ask', 'Who could help?'],
      ['people', '/network/people', 'People'],
    ]) {
      const at = `${name} at ${scale * 100}%`;
      await p.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await p.getByText(title, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 40000 });
      const field = p.getByRole('textbox').filter({ visible: true }).first();
      await field.waitFor({ timeout: 20000 });
      await sleep(900);
      const popup = p.getByRole('dialog').getByRole('button', { name: 'Close', exact: true });
      if (await popup.count()) await popup.click();
      await R.shot(p, `find-${name}-${scale * 100}`);
      // Where the list is longer than its window; a window of no height is the worst case of that.
      const list = () => p.evaluate(() => [...document.querySelectorAll('div')].filter((e) => /auto|scroll/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 4).map((e) => e.scrollTop));
      await p.mouse.move(150, 300);
      // Again until it moves: a new window beside busy ones may drop the first one.
      const scroll = async () => {
        await p.mouse.wheel(0, 600);
        await sleep(300);
        return (await list()).every((top) => top > 0);
      };
      expect(await waitFor(scroll, { timeout: 4000 }), `${at}: a scroll over the page does not move the list`);
      await field.click();
      await p.keyboard.type('kai', { delay: 60 });
      await sleep(500);
      const now = await field.evaluate((e) => ({ value: e.value, focused: e === document.activeElement }));
      expect(now.value === 'kai' && now.focused, `${at}: the field has "${now.value}"${now.focused ? '' : ' and lost the focus'}`);
    }
    await ctx.close();
  }
});

await R.check('look: both sizes, both schemes, 200% text, the longest name', async () => {
  await call(env, as.long, 'introduce_two', { p_a: id.agrim, p_b: id.dev, p_note_a: 'You both play the accordion, badly and with joy.', p_note_b: 'You both play the accordion.' });
  await introduceTwo('long', 'kai', 'You would like each other. '.repeat(12).trim(), 'You both restore old bikes.');
  const state = await agrim.ctx.storageState();
  const pair = `with=${id.long}&and=${id.dev}`;
  const draft = JSON.stringify({ pair: [id.long, id.dev].sort().join(':'), lines: { [id.long]: 'You both restore old bikes', [id.dev]: 'You both restore old bikes, and neither of you can stop talking about it.' } });
  for (const [name, w, h, dark, scale] of [
    ['390-dark', 390, 844, true, 1],
    ['320-light', 320, 568, false, 1],
    ['320-dark', 320, 568, true, 1],
    ['390-200', 390, 844, false, 2],
    ['320-200', 320, 568, false, 2],
  ]) {
    const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: h }, colorScheme: dark ? 'dark' : 'light', reducedMotion: 'reduce' });
    if (scale !== 1) await ctx.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = `${16 * s}px`)), scale);
    await ctx.addInitScript((d) => localStorage.setItem('meshfolk-local:introduce-draft', d), draft);
    const p = await ctx.newPage();
    for (const [shot, route, ready] of [
      ['person', `/person/${id.long}`, `Introduce ${LONG} to someone`],
      ['pick', `/introduce?with=${id.long}`, `Who should ${LONG} meet?`],
      ['write', `/introduce?${pair}`, 'Write a note to each'],
      ['see', `/introduce?${pair}&see=1`, 'What each will see'],
      ['inbox', '/inbox?segment=requests', `${LONG} thinks you should meet someone`],
      ['introductions', '/introductions', 'Only you see this list.'],
    ]) {
      await p.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 90000 });
      const words = p.getByText(ready, { exact: true }).filter({ visible: true }).first();
      await words.waitFor({ timeout: 40000 });
      await sleep(700);
      if (shot === 'person') {
        const popup = p.getByRole('dialog').getByRole('button', { name: 'Close', exact: true });
        if (await popup.count()) await popup.click();
        await words.scrollIntoViewIfNeeded();
        await sleep(400);
      }
      expect((await wide(p)) <= 0, `${name} ${shot} sticks out by ${await wide(p)}`);
      await R.shot(p, `${name}-${shot}`);
      if (scale !== 1 && shot !== 'person') {
        // The far end of a long page.
        await p.mouse.move(w / 2, h / 2);
        await p.mouse.wheel(0, 5000);
        await sleep(400);
        await R.shot(p, `${name}-${shot}-end`);
      }
    }
    await ctx.close();
  }
});

for (const p of [agrim, noor, kai]) {
  if (p.logs.length) R.note(`${p.name}: ${[...new Set(p.logs)].slice(0, 4).join(' | ')}`);
  await p.close();
}
await browser.close();
process.exit(R.finish() ? 0 : 1);
