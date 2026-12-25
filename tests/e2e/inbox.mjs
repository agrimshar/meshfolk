// Asking for help, from the first word to the yes, in a real browser with three people.
//
//   node tests/e2e/inbox.mjs [--base=http://localhost:8081] [--out=<dir>]
//
// World inbox (--connected --four: Sam met Agrim, Priya and Ravi; Agrim met only Sam until
// "closed", when he meets Ravi).
//
// ask        The Ask popup says who reads it and gives a real example; the ask waits in "You asked".
// card       Sam's card: who asks, the words, the day, three answers, one filled button.
// menu       Report and Block, one tap from the words, on his card and on hers (there: for both).
// pick       Matches first, then everyone he met; his private line beside Priya, found by search,
//            and nowhere in what Priya receives.
// introduce  One tap opens the confirm, which says who reads the note. "Add another", up to three.
//            Sent, the popup says so for a moment and closes by itself. The ask stays under "You
//            introduced", and somebody else can be added later.
// target     Priya's card: Sam's note first and largest, then Agrim's words. "Not now" asks once.
// yes        She says yes, gets the moment, and says hello in the chat. Agrim, whose app was closed,
//            gets his when he opens it, once, and not after a reload. Sam gets his.
// pass       Sam passes: Agrim's row does not change. On its last day it closes; "Ask someone
//            else" keeps the words, with the new name in them.
// help       "I can help" with a first line opens their chat, his words on top; Agrim is told.
// offline    The list of people opens without a network. An introduction and "I can help" given
//            then wait on the phone and are sent when it is back.
// last day   "Answer by 9:40 PM today", and after it nothing is left to answer; the ask still waits.
// stop       "Stop waiting" closes my own ask.
// past       What is over, by month, behind one row.
// ear        What the eye sees go is said: a pass, a block, an ask that is sent, my own ask stopped.
//            A row that opens hands the focus to the title of its card.
// keyboard   Tab and Enter alone: the card, the list, the confirm; focus comes back.
// look       390x844 and 320x568, light and dark, and 200% text; nothing sticks out sideways.
// block      Sam blocks Agrim from the card: it goes, and Agrim is not told.
//
// Prints one line per check, saves numbered screenshots and results.json into --out, exits 1 if a
// check failed. Needs the app at --base (`npm run web`), the local Supabase stack and Chromium.
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright';

import { ageRequests, call, meet, session, setAskedAgo, waitingAsks } from './lib/asks.mjs';
import { parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { signIn } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const R = createReport(path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-inbox-${Date.now().toString(36)}`))));
const env = readEnv();
execSync('npm --prefix tests/backend run seed -- --world=inbox --connected --four', { cwd: repoRoot, stdio: 'pipe' });

const DAY = 24 * 60;
const LINE = 'Harbour market, she sold me a lamp';
const ASK = 'I need help with fundraising. Do you know anybody who has raised a seed round?';

const browser = await chromium.launch();
const api = {};
for (const name of ['agrim', 'sam', 'priya', 'ravi']) api[name] = await session(env, `inbox.${name}@meshfolk.test`, 'meshfolk-dev');
await call(env, api.sam, 'set_note', { p_contact: api.priya.userId, p_body: LINE });

const person = async (name, options = {}) => {
  const p = await new Person({ browser, base, env, name, email: `inbox.${name.toLowerCase()}@meshfolk.test`, password: 'meshfolk-dev', ...options }).open();
  await signIn(p);
  expect(await waitFor(() => p.path() === '/network', { timeout: 30000 }), `${name} did not reach Network`);
  return p;
};
const [agrim, sam, priya] = [await person('Agrim'), await person('Sam'), await person('Priya', { record: true })];

const inbox = (p) => p.goto('/inbox?segment=requests', { ready: () => p.seen('Inbox') });
const dialog = (p) => p.page.getByRole('dialog').filter({ visible: true });
const inDialog = (p, name) => dialog(p).getByRole('button', { name, exact: true });
const visibleText = async (p, words, timeout = 40000) => expect(await p.waitSeen(words, timeout, { exact: false }), `${p.name} does not see "${words}"`);
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const ask = (message) => call(env, api.agrim, 'create_intro_request', { p_mutual: api.sam.userId, p_message: message, p_tags: ['fundraising'] });
/** Filled buttons in view: the one thing to do. */
const filled = (p, scope = p.page) =>
  scope.getByRole('button').filter({ visible: true }).evaluateAll((els) => {
    const probe = document.createElement('div');
    return els.filter((e) => {
      const [r, g, b, a = 1] = (getComputedStyle(e).backgroundColor.match(/[\d.]+/g) ?? []).map(Number);
      probe.remove();
      return a === 1 && r + g + b < 200;
    }).length;
  });

/** Collects what the live regions say from now on. */
const listen = (p) =>
  p.page.evaluate(() => {
    window.__said = [];
    window.__ear?.disconnect();
    window.__ear = new MutationObserver(() => {
      for (const e of document.querySelectorAll('[aria-live],[role=status],[role=alert]')) {
        const words = e.textContent?.trim();
        if (words && window.__said.at(-1) !== words) window.__said.push(words);
      }
    });
    window.__ear.observe(document.body, { subtree: true, childList: true, characterData: true });
  });
const hears = async (p, words) => {
  const heard = () => p.page.evaluate(() => window.__said ?? []);
  expect(await waitFor(async () => (await heard()).some((line) => line.includes(words)), { timeout: 8000 }), `${p.name} does not hear "${words}", only ${JSON.stringify(await heard())}`);
};
const focused = (p) => p.page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '');

let first;

await R.check('ask: who reads it, an example, and it waits', async () => {
  await agrim.goto(`/person/${api.sam.userId}`, { ready: () => agrim.button(/^Ask Sam/, { exact: false }).count() });
  await agrim.tap(agrim.button(/^Ask Sam/, { exact: false }), 'Ask Sam');
  await visibleText(agrim, 'Ask Sam, or someone Sam knows');
  await visibleText(agrim, 'Only Sam and the people Sam picks see this.');
  await R.shot(agrim.page, 'ask-empty');
  await agrim.tap(inDialog(agrim, 'Do you know someone who has raised a seed round?'), 'the example');
  await dialog(agrim).getByRole('textbox').fill(ASK);
  await R.shot(agrim.page, 'ask-written');
  await listen(agrim);
  await agrim.tap(inDialog(agrim, 'Send to Sam'), 'Send');
  await hears(agrim, 'Sam');
  await visibleText(agrim, 'You asked');
  await visibleText(agrim, 'Waiting. Closes');
  first = (await waitingAsks(env, api.agrim))[0].id;
  await sleep(600);
  await R.shot(agrim.page, 'asked-waiting');
});

await R.check('card: three answers and one filled button', async () => {
  await inbox(sam);
  await visibleText(sam, 'Agrim asks you');
  await visibleText(sam, 'Answer by');
  await visibleText(sam, ASK);
  for (const name of ['Introduce someone', 'I can help', 'Pass']) expect(await sam.button(name).count(), `no "${name}"`);
  expect((await filled(sam)) === 1, `${await filled(sam)} filled buttons`);
  await R.shot(sam.page, 'card');
});

await R.check('menu: Report and Block beside his words', async () => {
  await sam.tap(sam.button("More about Agrim's ask"), 'More');
  for (const name of [/^Report Agrim/, /^Block Agrim/]) expect(await waitFor(() => dialog(sam).getByRole('button', { name }).count()), `no ${name}`);
  await sleep(400);
  await R.shot(sam.page, 'card-menu');
  await sam.tap(inDialog(sam, 'Cancel'), 'Cancel');
  await waitFor(async () => (await sam.dialogs()) === 0);
});

await R.check('pick: matches first, my line beside her, search over all of it', async () => {
  await sam.tap(sam.button('Introduce someone'), 'Introduce someone');
  await visibleText(sam, 'Who could help Agrim?');
  await visibleText(sam, 'May be able to help');
  await visibleText(sam, LINE);
  await visibleText(sam, 'Only you see your private lines.');
  await visibleText(sam, 'they show up here.');
  await R.shot(sam.page, 'pick');
  const search = sam.page.getByLabel('Find someone by name, tag or your private line about them');
  await search.fill('lamp');
  await sleep(300);
  expect(await sam.button(/^Priya/, { exact: false }).count(), 'the note does not find her');
  expect(!(await sam.button(/^Ravi/, { exact: false }).count()), 'it finds Ravi too');
  await search.fill('zzz');
  await visibleText(sam, 'Nothing in names, tags or your private lines.');
  await search.fill('');
});

await R.check('introduce: one tap opens the confirm; another, back and forth', async () => {
  await sam.tap(sam.button(/^Priya/, { exact: false }), 'Priya');
  await visibleText(sam, 'Introduce Agrim to Priya?');
  const note = await dialog(sam).getByRole('textbox').inputValue();
  expect(!/lamp|market/i.test(note), `my line is in the note: ${note}`);
  // Who reads the note, before it is sent: the asker reads it too, once there is a chat.
  await visibleText(sam, 'so Agrim reads it too');
  await sleep(500);
  await R.shot(sam.page, 'introduce');
  await sam.tap(inDialog(sam, 'Add another'), 'Add another');
  await waitFor(async () => (await sam.dialogs()) === 0);
  await visibleText(sam, 'Who else could help Agrim?');
  await sam.button('Continue with Priya').first().waitFor();
  await R.shot(sam.page, 'introduce-another');
  await sam.tap(sam.button(/^Ravi/, { exact: false }), 'Ravi');
  await visibleText(sam, 'Introduce Agrim to Priya and Ravi?');
  await sleep(500);
  await R.shot(sam.page, 'introduce-two');
  await sam.tap(inDialog(sam, 'Remove Ravi'), 'Remove Ravi');
  await visibleText(sam, 'Introduce Agrim to Priya?');
  await dialog(sam).getByRole('textbox').fill('Priya, meet Agrim. He is sharp, and easy to work with. Worth twenty minutes.');
  await sam.tap(inDialog(sam, 'Introduce Agrim'), 'Introduce Agrim');
  await visibleText(sam, 'Sent to Priya');
  await visibleText(sam, "You'll hear if Priya says yes. If not, nobody is told.");
  expect(!(await dialog(sam).getByRole('textbox').count()), 'the form is still there');
  await R.shot(sam.page, 'introduce-sent');
  expect(await waitFor(async () => (await sam.dialogs()) === 0 && sam.path() === '/inbox', { timeout: 6000 }), `it does not close by itself, at ${sam.path()}`);
  await visibleText(sam, 'You introduced');
  await visibleText(sam, 'Agrim and Priya');
  await visibleText(sam, 'Waiting for Priya');
  await R.shot(sam.page, 'introduced');
});

await R.check('introduce: somebody else can be added until the last day', async () => {
  await waitFor(() => sam.button('Add someone else for Agrim').count(), { timeout: 20000 });
  await sam.tap(sam.button('Add someone else for Agrim'), 'Add someone else');
  await visibleText(sam, 'Who else could help Agrim?');
  await sam.button(/^Ravi/, { exact: false }).first().waitFor();
  expect(!(await sam.button(/^Priya/, { exact: false }).count()), 'Priya can be picked twice');
  await sam.tap(sam.button(/^Ravi/, { exact: false }), 'Ravi');
  await visibleText(sam, 'Introduce Agrim to Ravi?');
  await sam.tap(inDialog(sam, 'Introduce Agrim'), 'Introduce Agrim');
  await visibleText(sam, 'Waiting for Priya and Ravi');
  await R.shot(sam.page, 'introduced-two');
});

await R.check('target: his note first, then what he wrote', async () => {
  await inbox(priya);
  await visibleText(priya, 'Sam wants you to meet Agrim');
  const size = (words) => priya.text(words, { exact: false }).first().evaluate((e) => ({ size: parseFloat(getComputedStyle(e).fontSize), top: e.getBoundingClientRect().top }));
  const [note, words] = [await size('He is sharp'), await size('raised a seed round')];
  expect(note.size > words.size && note.top < words.top, `note ${JSON.stringify(note)}, words ${JSON.stringify(words)}`);
  expect((await filled(priya)) === 1, `${await filled(priya)} filled buttons`);
  await R.shot(priya.page, 'target');
  // All of the line: "lamp" alone is also in "clamp", which the dev server sends when a file is saved.
  const leak = priya.received.find((r) => r.body.includes('she sold me a lamp'));
  expect(!leak, `Sam's private line reached Priya: ${leak?.kind} ${leak?.url}`);
  // His words come from a stranger: both names are in the menu, the stranger first.
  await priya.tap(priya.button("More about Agrim's ask"), 'More');
  await waitFor(() => dialog(priya).getByRole('button', { name: /^Block Agrim/ }).count());
  const items = await dialog(priya).getByRole('button', { name: /^(Report|Block)/ }).evaluateAll((els) => els.map((e) => (e.getAttribute('aria-label') ?? e.textContent).split('.')[0].slice(0, 12)));
  expect(items.length === 4 && /^Report Agrim/.test(items[0]) && /^Report Sam/.test(items[2]), `the menu: ${JSON.stringify(items)}`);
  await sleep(400);
  await R.shot(priya.page, 'target-menu');
  await priya.tap(inDialog(priya, 'Cancel'), 'Cancel');
  await waitFor(async () => (await priya.dialogs()) === 0);
  // A no is asked once, in the words of its question, and can be left.
  await priya.tap(priya.button('Not now'), 'Not now');
  await visibleText(priya, 'Say not now to meeting Agrim?');
  await sleep(400);
  await R.shot(priya.page, 'not-now');
  expect(await inDialog(priya, 'Not now').count(), 'no "Not now"');
  await priya.tap(inDialog(priya, 'Go back'), 'Go back');
  await waitFor(async () => (await priya.dialogs()) === 0);
  expect(await priya.button('Meet Agrim').count(), 'the card went away');
});

await R.check('yes: she is in the chat, and both others get the moment, once', async () => {
  // Agrim's app is closed when it happens.
  await agrim.page.goto('about:blank');
  await sam.goto('/network', { ready: () => sam.page.getByRole('tab').count() });
  await priya.tap(priya.button('Meet Agrim'), 'Meet Agrim');
  // Hers comes at once, and leads to the chat.
  await visibleText(priya, 'Sam introduced you to Agrim');
  await sleep(900);
  await R.shot(priya.page, 'moment-priya');
  await priya.tap(inDialog(priya, 'Say hello to Agrim'), 'Say hello');
  expect(await waitFor(() => priya.path().startsWith('/chat/')), `Priya is at ${priya.path()}`);
  await visibleText(sam, 'Priya said yes');
  await visibleText(sam, 'You introduced them.');
  await sleep(900);
  await R.shot(sam.page, 'moment-sam');
  await sam.tap(inDialog(sam, 'Close'), 'Close');
  await agrim.goto('/network', { ready: () => agrim.page.getByRole('tab').count() });
  await visibleText(agrim, 'Sam introduced you to Priya');
  await sleep(900);
  await R.shot(agrim.page, 'moment-agrim');
  await agrim.tap(inDialog(agrim, 'Close'), 'Close');
  for (const p of [agrim, sam]) {
    await p.goto('/network', { ready: () => p.page.getByRole('tab').count() });
    await sleep(4000);
    expect((await p.dialogs()) === 0, `${p.name} is told twice`);
  }
  await inbox(agrim);
  await visibleText(agrim, 'Sam introduced you to Priya');
  await R.shot(agrim.page, 'asked-accepted');
  // Priya has had hers.
  await priya.goto('/network', { ready: () => priya.page.getByRole('tab').count() });
  await sleep(3000);
  expect((await priya.dialogs()) === 0, 'Priya is told about her own yes');
});

await R.check('pass: he hears nothing; it closes on its day, and the words are kept', async () => {
  await ageRequests(api.agrim.userId, 13 * 60);
  const id = await ask('Hi Sam, I need a second pair of eyes on my deck. Could you help, or do you know someone who can?');
  await inbox(sam);
  await sam.tap(sam.button('Pass'), 'Pass');
  await visibleText(sam, 'Pass this time?');
  await sleep(400);
  await R.shot(sam.page, 'pass');
  await listen(sam);
  await sam.tap(inDialog(sam, 'Pass'), 'Pass');
  await hears(sam, 'You passed. Nobody is told.');
  expect(await sam.waitGone('Agrim asks you'), 'the card stays');
  await inbox(agrim);
  await visibleText(agrim, 'A second pair of eyes on my deck');
  await visibleText(agrim, 'Waiting. Closes');
  await setAskedAgo([{ id, minutesAgo: 7 * DAY + 5 }]);
  await meet(env, api.agrim, api.ravi);
  await inbox(agrim);
  // Meeting Ravi is told by itself; the closed ask is under it.
  if (await agrim.waitSeen("You're connected with Ravi", 6000)) await agrim.closePopups();
  await agrim.button('Ask someone else').first().waitFor();
  await R.shot(agrim.page, 'asked-closed');
  await agrim.tap(agrim.button('Ask someone else'), 'Ask someone else');
  await visibleText(agrim, 'Who else could help?');
  await agrim.button(/^Ask Ravi/, { exact: false }).first().waitFor();
  expect(!(await agrim.button(/^Ask Sam/, { exact: false }).count()), 'Sam is offered again');
  await R.shot(agrim.page, 'ask-else');
  await agrim.tap(agrim.button(/^Ask Ravi/, { exact: false }), 'Ravi');
  const words = await dialog(agrim).getByRole('textbox').inputValue();
  expect(words.startsWith('Hi Ravi, I need a second pair'), `the words: ${words}`);
  await sleep(500);
  await R.shot(agrim.page, 'ask-else-popup');
  await agrim.tap(inDialog(agrim, 'Close'), 'Close');
});

await R.check('help: their chat opens with his words, and he is told', async () => {
  await ask('Hi Sam, could you look at my landing page? Could you help, or do you know someone who can?');
  await inbox(sam);
  await sam.tap(sam.button('I can help'), 'I can help');
  await visibleText(sam, 'Help Agrim yourself?');
  await dialog(sam).getByRole('textbox').fill('Happy to. Send me the link.');
  await sleep(400);
  await R.shot(sam.page, 'help');
  // His phone has shown the ask as waiting; then it is on another tab.
  await inbox(agrim);
  await visibleText(agrim, 'Could you look at my landing page?');
  await agrim.goto('/network', { ready: () => agrim.page.getByRole('tab').count() });
  // Pressed twice in a hurry, it is one answer.
  let answers = 0;
  sam.page.on('request', (r) => (answers += r.method() === 'POST' && r.url().endsWith('/rpc/help_directly') ? 1 : 0));
  await inDialog(sam, 'I can help').dblclick();
  expect(await waitFor(() => sam.path().startsWith('/chat/')), `Sam is at ${sam.path()}`);
  expect(answers === 1, `"I can help" was sent ${answers} times`);
  await visibleText(sam, 'Happy to. Send me the link.');
  await sleep(600);
  await R.shot(sam.page, 'help-chat');
  await visibleText(agrim, 'Sam can help');
  await sleep(900);
  await R.shot(agrim.page, 'moment-help');
  await agrim.tap(inDialog(agrim, 'Open chat'), 'Open chat');
  expect(await waitFor(() => agrim.path().startsWith('/chat/')), `Agrim is at ${agrim.path()}`);
});

await R.check('offline: an introduction and "I can help" wait on the phone and are sent', async () => {
  await ageRequests(api.agrim.userId, 13 * 60);
  const [one, two] = [await ask('Someone who has hired in Berlin'), await call(env, api.priya, 'create_intro_request', { p_mutual: api.sam.userId, p_message: 'A quiet place to work on Fridays', p_tags: [] })];
  await inbox(sam);
  await visibleText(sam, 'Priya asks you');
  // Whichever closes first is open; his is the older one. Hers opens from its row, and then his again.
  await sam.tap(sam.button(/^Priya asks you/, { exact: false }), 'her row');
  expect(await waitFor(async () => (await focused(sam)) === 'Priya asks you', { timeout: 4000 }), `the card opened, focus is at "${await focused(sam)}"`);
  await sam.tap(sam.button(/^Agrim asks you/, { exact: false }), 'his row');
  // The people came along with the card: the list opens without a network, and was never open before.
  await sleep(2500);
  await sam.ctx.setOffline(true);
  await sleep(500);
  await sam.tap(sam.button('Introduce someone'), 'Introduce someone');
  await sam.button(/^Ravi/, { exact: false }).first().waitFor();
  await sam.tap(sam.button(/^Ravi/, { exact: false }), 'Ravi');
  await sam.tap(inDialog(sam, 'Introduce Agrim'), 'Introduce Agrim');
  await visibleText(sam, "Sends when you're back online");
  await sam.tap(sam.button('I can help'), 'I can help');
  await sam.tap(inDialog(sam, 'I can help'), 'I can help');
  await visibleText(sam, 'You said you can help.');
  await sleep(600);
  await R.shot(sam.page, 'offline');
  const status = async (who, id) => (await call(env, who, 'get_inbox')).find((r) => r.id === id);
  expect((await status(api.priya, two)).status === 'waiting', 'it is on the server already');
  await sam.ctx.setOffline(false);
  expect(await waitFor(async () => (await status(api.priya, two)).status === 'accepted', { timeout: 30000 }), 'I can help is not sent');
  expect(await waitFor(async () => (await status(api.sam, one)).status === 'waiting', { timeout: 30000 }), 'the introduction is not sent');
  await visibleText(sam, 'Waiting for Ravi');
  expect(sam.path() === '/inbox', `Sam was taken to ${sam.path()}`);
  await R.shot(sam.page, 'offline-sent');
});

await R.check('last day: the hour counts, and after it nothing is left to answer', async () => {
  await ageRequests(api.agrim.userId, 13 * 60);
  const id = await ask('Who knows a good notary?');
  await setAskedAgo([{ id, minutesAgo: 4 * DAY - 30 }]);
  await inbox(sam);
  expect(await waitFor(async () => /Answer by \d+:\d\d [AP]M (today|tomorrow)|Answer by tomorrow/.test(await sam.bodyText()), { timeout: 20000 }), 'no hour on the last day');
  await R.shot(sam.page, 'last-day');
  await setAskedAgo([{ id, minutesAgo: 4 * DAY + 5 }]);
  await inbox(sam);
  await sleep(2500);
  expect(!(await sam.seen('Who knows a good notary?', { exact: false })), 'it can still be answered');
  await inbox(agrim);
  await visibleText(agrim, 'Who knows a good notary?');
  expect(await agrim.seen('Waiting. Closes', { exact: false }), 'Agrim sees that it is over');
});

await R.check('stop: my own ask closes at once', async () => {
  await agrim.tap(agrim.button(/^You asked Sam\. Who knows a good notary/, { exact: false }), 'the row');
  await sleep(500);
  await R.shot(agrim.page, 'my-ask');
  await agrim.tap(inDialog(agrim, 'Stop waiting'), 'Stop waiting');
  await visibleText(agrim, 'Stop waiting for Sam?');
  await listen(agrim);
  await agrim.tap(inDialog(agrim, 'Stop waiting'), 'Stop waiting');
  await hears(agrim, 'Your ask to Sam is closed.');
  expect(await waitFor(async () => !(await waitingAsks(env, api.agrim)).some((r) => r.message.includes('notary'))), 'it still waits');
  expect(await waitFor(() => agrim.button(/^You asked Sam\. Who knows a good notary\? Closed/, { exact: false }).count()), 'the row does not say Closed');
});

await R.check('past: one clear row, then everything by month', async () => {
  await inbox(sam);
  await sam.tap(sam.button('Past requests'), 'Past requests');
  await visibleText(sam, 'Everything here is over.');
  await visibleText(sam, 'You helped Agrim');
  await visibleText(sam, 'You passed. Asked');
  // What opens is a button (a yes, my own ask); the rest only says what happened.
  expect(await sam.button(/^You helped Agrim/, { exact: false }).count(), 'the yes does not open its chat');
  expect(!(await sam.button(/^Agrim asked you/, { exact: false }).count()), 'a pass looks like it opens');
  await sleep(500);
  await R.shot(sam.page, 'past');
});

await R.check('keyboard: from the card to the confirm and back', async () => {
  await ageRequests(api.agrim.userId, 13 * 60);
  await ask('Someone who restores old bikes');
  await inbox(sam);
  await sam.button('Introduce someone').first().waitFor();
  const now = () => focused(sam);
  const tabTo = async (name) => {
    for (let i = 0; i < 25; i++) {
      if (name.test(await now())) return;
      await sam.page.keyboard.press('Tab');
    }
    throw new Error(`Tab never reaches ${name}, last at "${await now()}"`);
  };
  await tabTo(/^Introduce someone$/);
  await sam.page.keyboard.press('Enter');
  await visibleText(sam, 'Who could help Agrim?');
  await sam.button(/^Priya/, { exact: false }).first().waitFor();
  await tabTo(/^Priya/);
  await R.shot(sam.page, 'keyboard-pick');
  await sam.page.keyboard.press('Enter');
  await visibleText(sam, 'Introduce Agrim to Priya?');
  await sleep(400);
  await sam.page.keyboard.press('Escape');
  expect(await waitFor(async () => (await sam.dialogs()) === 0), 'Escape does not close it');
  await sleep(300);
  expect(/^Priya/.test(await now()), `focus is at "${await now()}"`);
});

await R.check('look: both sizes, both schemes, 200% text', async () => {
  await ageRequests(api.agrim.userId, 13 * 60);
  const waiting = await ask('Someone who restores old bikes and has a spare Saturday');
  const mine = (await call(env, api.agrim, 'get_inbox')).find((r) => r.status === 'closed').id;
  // Priya's card again: a new ask, picked for her.
  await call(env, api.sam, 'submit_vouch', { p_request: waiting, p_targets: [{ target: api.ravi.userId, note: 'You both spend your weekends in sheds. I think you would like each other.' }] });
  await ageRequests(api.agrim.userId, 13 * 60);
  await ask('Hi Sam, I need someone who has raised a seed round. Could you help, or do you know someone who can?');
  const open = (await call(env, api.sam, 'get_inbox')).find((r) => r.status === 'needs_answer').id;
  const states = { agrim: await agrim.ctx.storageState(), sam: await sam.ctx.storageState(), ravi: null };
  const ravi = await person('Ravi');
  states.ravi = await ravi.ctx.storageState();
  await ravi.close();
  for (const [name, w, h, dark, scale] of [
    ['390-light', 390, 844, false, 1],
    ['390-dark', 390, 844, true, 1],
    ['320-light', 320, 568, false, 1],
    ['320-dark', 320, 568, true, 1],
    ['390-200', 390, 844, false, 2],
    ['320-200', 320, 568, false, 2],
  ]) {
    for (const [who, route, ready, label] of [
      ['sam', '/inbox?segment=requests', 'Agrim asks you', 'card'],
      ['sam', `/pick/${open}`, 'Who could help Agrim?', 'pick'],
      ['ravi', '/inbox?segment=requests', 'Sam wants you to meet Agrim', 'target'],
      ['agrim', '/inbox?segment=requests', 'You asked', 'asked'],
      ['agrim', `/ask?from=${mine}`, 'Who else could help?', 'else'],
    ]) {
      const ctx = await browser.newContext({ storageState: states[who], viewport: { width: w, height: h }, colorScheme: dark ? 'dark' : 'light' });
      if (scale !== 1) await ctx.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = `${16 * s}px`)), scale);
      const p = await ctx.newPage();
      await p.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await p.getByText(ready, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 40000 });
      await sleep(1200);
      await R.shot(p, `${name}-${label}`);
      expect((await wide(p)) <= 0, `${name} ${label} sticks out by ${await wide(p)}`);
      if (label === 'pick') {
        await p.getByRole('button', { name: /^Priya/ }).filter({ visible: true }).first().click();
        await p.getByRole('dialog').getByRole('button', { name: 'Introduce Agrim', exact: true }).waitFor();
        await sleep(700);
        await R.shot(p, `${name}-introduce`);
      }
      await ctx.close();
    }
  }
});

await R.check('block: the card goes, it is said, and his ask still waits', async () => {
  const { id } = (await call(env, api.sam, 'get_inbox')).find((r) => r.status === 'needs_answer');
  await inbox(sam);
  await sam.tap(sam.button("More about Agrim's ask"), 'More');
  await sam.tap(dialog(sam).getByRole('button', { name: /^Block Agrim/ }), 'Block Agrim');
  await visibleText(sam, 'Block Agrim?');
  await sleep(400);
  await listen(sam);
  await sam.tap(inDialog(sam, 'Block'), 'Block');
  await hears(sam, 'Blocked Agrim.');
  expect(await sam.waitGone('Agrim asks you'), 'the card stays');
  expect((await waitingAsks(env, api.agrim)).some((r) => r.id === id), 'Agrim can see that he was blocked');
});

for (const p of [agrim, sam, priya]) for (const line of p.logs) R.note(line);
await browser.close();
process.exit(R.finish() ? 0 : 1);
