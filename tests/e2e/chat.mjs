// Chats, from an empty list to a chat I left, in a real browser with three people.
//
//   node tests/e2e/chat.mjs [--base=http://localhost:8081] [--out=<dir>]
//
// World chat (--connected --four: Sam met Agrim, Priya and Ravi; Agrim met only Sam), and Noa, who
// has met nobody.
//
// empty      Nobody met: "Show my code". Somebody met: "Say hello", which opens our chat with the
//            first words in the composer and sends nothing.
// list       A new message: stronger words, a dot and "New" first, gone once read. Muting: words
//            that are true, a bell in the row, "Muted" last.
// loading    A chat that is not here yet already says whose it is.
// gone       The other person has just deleted their account and I write to them: calm words, one way
//            back, and nothing that acts on somebody who is not there.
// help       "I can help" puts the ask into our chat: both read where it comes from, in the chat and
//            in the list, and have something to say next.
// starters   An introduction chat offers two openers built from the ask; a tap fills the composer
//            and sends nothing. A wave is one tap and one message; the other person can wave back,
//            then nothing is offered. The introducer's line says for whom it was written.
// writing    Line breaks stay. A link asks before it opens. A draft waits in its chat.
// refused    Words the filter refuses: a kind line, Edit puts them back into the composer.
// failed     The server does not answer: "Not sent." with "Try again" and "Discard", and in the list.
// offline    The banner; the message says that it waits, and goes when the phone is back.
// silent     The same on a line that carries nothing while the browser says it is online.
// newest     Scrolled up in a long thread, a button leads to the newest and says when there is more;
//            what I read stays where it is; the days stand between. One new message changes itself
//            and the one before it, however many are above.
// held       A message that comes, or goes, while the chat is being read again is never taken off the
//            screen by the older answer. Opening a long chat again reads its newest page only.
// missed     A message that came while the app was closed, seconds after I had looked, is there.
// report     One message, from its own menu, with its words in the report. The toast lies on no message.
// block      Somebody in the chat I am not connected to: the chat goes on without their messages.
// leave      It asks first; then the chat stays readable, and a line stands where the composer was.
// keyboard   Tab reaches a message, its menu and the composer.
// look       390x844 and 320x568, light and dark, and 200% text, with long words, right-to-left
//            text and emoji; nothing sticks out sideways, every target is 48px high.
//
// Prints one line per check, saves numbered screenshots and results.json into --out, exits 1 if a
// check failed. Needs the app at --base (`npm run web`), the local Supabase stack and Chromium.
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright';

import { asAdmin, call, session, signUp } from './lib/asks.mjs';
import { parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { signIn } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const R = createReport(path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-chat-${Date.now().toString(36)}`))));
const env = readEnv();
execSync('npm --prefix tests/backend run seed -- --world=chat --connected --four', { cwd: repoRoot, stdio: 'pipe' });

const browser = await chromium.launch();
const api = {};
for (const name of ['agrim', 'sam', 'priya', 'ravi']) api[name] = await session(env, `chat.${name}@meshfolk.test`, 'meshfolk-dev');
const noaEmail = `chat.noa${Date.now().toString(36)}@meshfolk.test`;
await signUp(env, noaEmail, 'meshfolk-dev', { first_name: 'Noa' });

const person = async (name, options = {}) => {
  const p = await new Person({ browser, base, env, name, email: `chat.${name.toLowerCase()}@meshfolk.test`, password: 'meshfolk-dev', scale: 1, ...options }).open();
  await signIn(p);
  expect(await waitFor(() => p.path() === '/network', { timeout: 30000 }), `${name} did not reach Network`);
  return p;
};
const [agrim, sam, priya] = [await person('Agrim'), await person('Sam'), await person('Priya')];

// ── Small helpers ───────────────────────────────────────────────────────────────────────────
const chats = (p) => p.goto('/inbox?segment=chats', { ready: () => p.seen('Inbox') });
const openChat = (p, id) => p.goto(`/chat/${id}`, { ready: async () => (await composer(p).count()) > 0 });
const composer = (p) => p.page.getByRole('textbox', { name: 'Message', exact: true });
const words = (p) => composer(p).inputValue();
const thread = (p) => p.page.getByRole('log', { name: 'Messages' });
const inThread = (p, t, options = {}) => thread(p).getByText(t, { exact: true, ...options });
const dialog = (p) => p.page.getByRole('dialog').filter({ visible: true });
const inDialog = (p, name) => dialog(p).getByRole('button', { name });
const sees = async (p, t, timeout = 30000) => expect(await p.waitSeen(t, timeout, { exact: false }), `${p.name} does not see "${t}"`);
const gone = async (p, locator, what) => expect(await waitFor(async () => (await locator.count()) === 0), `${p.name} still sees ${what}`);
const press = (p, name) => p.tap(p.button(name), name);
const send = async (p, text) => {
  await composer(p).fill(text);
  await press(p, 'Send');
};
/** A message through the API, as the app stores it. */
const write = async (who, conversation, body) => {
  const res = await fetch(`${env.supabaseUrl}/rest/v1/messages`, {
    method: 'POST',
    headers: { apikey: env.anonKey, Authorization: `Bearer ${who.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ conversation_id: conversation, body }),
  });
  if (!res.ok) throw new Error(`write: ${res.status} ${await res.text()}`);
};
const texts = (conversation) =>
  asAdmin(async (db) => (await db.query("select body from messages where conversation_id = $1 and kind = 'text' order by id", [conversation])).rows.map((r) => r.body));
const focused = (p) => p.page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent ?? '');
const wide = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const settle = () => sleep(500);
/** Everything this page has loaded is older by so many ms, so opening a screen reads it again. */
const later = (p, ms) => p.page.evaluate((more) => void (Date.now = ((now) => () => now() + more)(Date.now.bind(Date))), ms);

let direct;
let group;

await R.check('empty: with nobody met, the way to meet somebody', async () => {
  const noa = await person('Noa', { email: noaEmail });
  await chats(noa);
  await sees(noa, 'No chats yet');
  await settle();
  await R.shot(noa.page, 'empty-nobody');
  await press(noa, 'Show my code');
  expect(await waitFor(() => noa.path() === '/meet'), `it leads to ${noa.path()}`);
  await noa.close();
});

await R.check('empty: with somebody met, "Say hello" opens our chat and sends nothing', async () => {
  await chats(agrim);
  await sees(agrim, "Say hello to someone you've met.");
  await settle();
  await R.shot(agrim.page, 'empty-hello');
  await press(agrim, 'Say hello to Sam');
  expect(await waitFor(() => agrim.path().startsWith('/chat/')), `it leads to ${agrim.path()}`);
  direct = agrim.path().split('/')[2];
  await sees(agrim, 'Only you two can see this chat.');
  expect(await waitFor(async () => (await words(agrim)) === 'Hi Sam, great to meet you!'), `the composer holds "${await words(agrim)}"`);
  expect((await texts(direct)).length === 0, 'something was sent');
  await settle();
  await R.shot(agrim.page, 'hello');
  await press(agrim, 'Send');
  expect(await waitFor(async () => (await texts(direct)).length === 1), 'it was not sent');
  await sees(agrim, 'Sent');
});

await R.check('list: a new message is new until it is read', async () => {
  await chats(sam);
  const row = (name) => sam.button(name, { exact: false });
  expect(await waitFor(() => row(/^New\. Agrim\. Hi Sam, great to meet you! \d/).count()), `no new row: ${(await sam.bodyText()).slice(0, 200)}`);
  await R.shot(sam.page, 'list-new');
  await sam.tap(row(/^New\. Agrim\./), 'the row');
  await sees(sam, 'Hi Sam, great to meet you!');
  expect(await agrim.waitSeen(/^Read \d{1,2}:\d\d/, 20000), 'Agrim does not see that it was read');
  await press(sam, 'Back');
  expect(await waitFor(() => row(/^Agrim\. Hi Sam/).count()), 'the row still reads "New"');
});

await R.check('mute: what it does, said truly, and shown in the list', async () => {
  await openChat(sam, direct);
  await press(sam, 'More');
  await sees(sam, 'No notifications from this chat. Nobody is told.');
  await settle();
  await R.shot(sam.page, 'menu-direct');
  await sam.tap(inDialog(sam, /^Mute/), 'Mute');
  await sees(sam, 'Muted.');
  await press(sam, 'Back');
  expect(await waitFor(() => sam.button(/^Agrim\..* Muted\.?$/, { exact: false }).count()), 'the row does not say Muted');
});

await R.check('help: the ask in our chat, where it comes from, and what to say next', async () => {
  const request = await call(env, api.agrim, 'create_intro_request', { p_mutual: api.sam.userId, p_message: 'Hi Sam, could you or someone you know look over our landing page?', p_tags: ['copywriting'] });
  await openChat(agrim, direct);
  await call(env, api.sam, 'help_directly', { p_request: request.id ?? request });
  await sees(agrim, 'You asked this, and Sam can help.');
  await agrim.button('Thank you. When could we talk?').waitFor();
  await gone(agrim, thread(agrim).getByText(/^(Sent|Read)/), 'a read line under words I did not write here');
  await settle();
  await R.shot(agrim.page, 'help-asked');
  // It is news to him although it stands in his name, until he looks. He is looking.
  expect(await waitFor(async () => (await call(env, api.agrim, 'get_chats')).every((c) => !c.unread)), 'the ask that came while he looked still reads as new');
  await chats(sam);
  expect(await waitFor(() => sam.button(/^Agrim\. You said you can help\./, { exact: false }).count()), (await sam.bodyText()).slice(0, 200));
  await sam.tap(sam.button(/^Agrim\./, { exact: false }), 'the row');
  await sees(sam, 'Agrim asked this, and you can help.');
  await settle();
  await R.shot(sam.page, 'help-helper');
  await press(sam, 'Happy to help. When could we talk?');
  expect((await words(sam)) === 'Happy to help. When could we talk?', `the composer holds "${await words(sam)}"`);
  await press(sam, 'Send');
  await inThread(agrim, 'Happy to help. When could we talk?').waitFor();
  await gone(agrim, agrim.button(/^Thank you\./), 'an opener once there is something to answer');
});

await R.check('starters: openers fill the composer, a wave is one message, then one back', async () => {
  const request = await call(env, api.agrim, 'create_intro_request', { p_mutual: api.sam.userId, p_message: 'Do you know someone who has raised a seed round?', p_tags: ['fundraising'] });
  const id = request.id ?? request;
  await call(env, api.sam, 'submit_vouch', { p_request: id, p_targets: [{ target: api.priya.userId, note: 'Priya, meet Agrim. He asks good questions.' }] });
  const asked = (await call(env, api.priya, 'get_inbox')).find((r) => r.role === 'target');
  await call(env, api.priya, 'respond_to_intro', { p_request: asked.id, p_accept: true });
  group = (await call(env, api.priya, 'get_chats')).find((c) => c.kind === 'intro').id;

  await openChat(agrim, group);
  const opener = 'Hi Priya, could I ask you about fundraising?';
  await sees(agrim, opener);
  await sees(agrim, 'Sam to Priya');
  await settle();
  await R.shot(agrim.page, 'starters');
  await press(agrim, opener);
  expect((await words(agrim)) === opener, `the composer holds "${await words(agrim)}"`);
  expect((await focused(agrim)) === 'Message', `focus is at "${await focused(agrim)}"`);
  await gone(agrim, agrim.button('Wave to Priya'), 'the wave beside a draft');
  expect((await texts(group)).length === 0, 'an opener was sent');
  await composer(agrim).fill('');
  await press(agrim, 'Wave to Priya');
  expect(await waitFor(async () => (await texts(group)).join() === '👋 Hi Priya'), `sent: ${await texts(group)}`);
  await gone(agrim, agrim.button('Wave to Priya'), 'a second wave');

  await openChat(priya, group);
  await sees(priya, 'Wave to Agrim');
  await sees(priya, 'Sam to you');
  await gone(priya, priya.button(/^Hi Agrim, what would/), 'openers after a wave');
  await settle();
  await R.shot(priya.page, 'wave-back');
  await press(priya, 'Wave to Agrim');
  await inThread(agrim, '👋 Hi Agrim').waitFor();
  await openChat(sam, group);
  await gone(sam, sam.button(/^Wave to/), 'a wave for the introducer');
  await sees(sam, 'To Priya');
  await settle();
  await R.shot(sam.page, 'introducer');
});

await R.check('list: a group chat says who introduced whom', async () => {
  await chats(agrim);
  expect(await waitFor(() => agrim.button(/^Priya and Sam\. Sam introduced you\. Priya: 👋 Hi Agrim\./, { exact: false }).count()), (await agrim.bodyText()).slice(0, 200));
  await chats(sam);
  expect(await waitFor(() => sam.button(/Agrim and Priya\. You introduced them\./, { exact: false }).count()), (await sam.bodyText()).slice(0, 200));
  await R.shot(agrim.page, 'list');
});

await R.check('writing: line breaks stay, a link asks first, a draft waits', async () => {
  await openChat(agrim, group);
  await composer(agrim).fill('Two things:\n\n1. The deck\n2. A call');
  await press(agrim, 'Send');
  expect(await waitFor(async () => (await texts(group)).includes('Two things:\n\n1. The deck\n2. A call')), 'the line breaks are gone');
  await send(agrim, 'Here it is: https://example.com/deck.');
  await inThread(priya, 'example.com/deck', { exact: false }).first().waitFor();
  await priya.page.getByRole('link', { name: /example\.com/ }).first().click();
  await sees(priya, 'Open this link?');
  await settle();
  await R.shot(priya.page, 'link');
  await priya.tap(inDialog(priya, 'Cancel'), 'Cancel');
  await gone(priya, dialog(priya), 'the popup');
  await composer(agrim).fill('Not finished');
  await press(agrim, 'Back');
  await sleep(600);
  await agrim.tap(agrim.button(/^Priya and Sam/, { exact: false }), 'the chat');
  expect(await waitFor(async () => (await words(agrim).catch(() => '')) === 'Not finished'), 'the draft is gone');
  await composer(agrim).fill('');
});

await R.check('refused: a kind line, and the words back in the composer', async () => {
  const refused = 'I will kill you';
  await send(agrim, refused);
  await press(agrim, 'Edit').catch(async (e) => {
    throw new Error(`${e.message.slice(0, 80)}: ${(await agrim.bodyText()).slice(-300)}`);
  });
  expect((await words(agrim)) === refused, `the composer holds "${await words(agrim)}"`);
  await gone(agrim, inThread(agrim, refused), 'the refused message');
  await send(agrim, refused);
  await agrim.button('Discard').waitFor();
  await settle();
  await R.shot(agrim.page, 'refused');
  await gone(agrim, agrim.button('Try again'), '"Try again" where it cannot help');
  await press(agrim, 'Discard');
  await gone(agrim, inThread(agrim, refused), 'the discarded message');
  expect(!(await texts(group)).includes(refused), 'it was stored');
});

await R.check('failed: "Not sent." with "Try again" and "Discard"', async () => {
  const broken = (route) => (route.request().method() === 'POST' ? route.fulfill({ status: 500, body: '{}' }) : route.continue());
  await agrim.page.route('**/rest/v1/messages**', broken);
  await send(agrim, 'Does this arrive?');
  await agrim.button('Try again').waitFor({ timeout: 60000 });
  await sees(agrim, 'Not sent.');
  await settle();
  await R.shot(agrim.page, 'failed');
  // Outside the chat it must not be lost.
  await press(agrim, 'Back');
  const row = agrim.button(/^Priya and Sam\. Sam introduced you\. Not sent: Does this arrive\?/, { exact: false });
  expect(await waitFor(() => row.count()), (await agrim.bodyText()).slice(0, 200));
  await settle();
  await R.shot(agrim.page, 'failed-list');
  await agrim.tap(row, 'the row');
  await agrim.button('Try again').waitFor();
  await agrim.page.unroute('**/rest/v1/messages**', broken);
  await press(agrim, 'Try again');
  expect(await waitFor(async () => (await texts(group)).filter((t) => t === 'Does this arrive?').length === 1), 'it did not arrive once');
  await gone(agrim, agrim.button('Discard'), 'the notice');
});

await R.check('offline: it says so, waits, and goes when the phone is back', async () => {
  await agrim.ctx.setOffline(true);
  await sees(agrim, "You're offline. Your messages send when you're back.");
  await send(agrim, 'Written in a tunnel');
  await sees(agrim, 'Waiting to send');
  await settle();
  await R.shot(agrim.page, 'offline');
  expect(!(await texts(group)).includes('Written in a tunnel'), 'it was sent without a network');
  await agrim.ctx.setOffline(false);
  expect(await waitFor(async () => (await texts(group)).includes('Written in a tunnel'), { timeout: 30000 }), 'it was not sent');
  await gone(agrim, agrim.page.getByText("You're offline", { exact: false }), 'the banner');
  await gone(agrim, inThread(agrim, 'Waiting to send'), 'the waiting line');
});

await R.check('silent: a line that carries nothing, though the phone says it is online: it waits and goes by itself', async () => {
  const silent = (route) => route.abort('failed');
  const calls = /\/(rest|auth|functions)\/v1\//;
  await agrim.page.route(calls, silent);
  expect(await agrim.page.evaluate(() => navigator.onLine), 'the browser knows');
  await send(agrim, 'Written on a train');
  await sees(agrim, 'Waiting to send');
  await sees(agrim, "You're offline. Your messages send when you're back.");
  // Longer than four tries take.
  await sleep(12000);
  expect(!(await agrim.button('Try again').count()), 'it gave up');
  expect(!(await texts(group)).includes('Written on a train'), 'it was sent without a line');
  await agrim.page.unroute(calls, silent);
  expect(await waitFor(async () => (await texts(group)).filter((t) => t === 'Written on a train').length === 1, { timeout: 15000 }), 'it was not sent by itself');
  await gone(agrim, agrim.page.getByText("You're offline", { exact: false }), 'the banner');
  await gone(agrim, inThread(agrim, 'Waiting to send'), 'the waiting line');
});

await R.check('newest: a way down, what is new, days between, my place kept', async () => {
  // Older messages, over some days.
  await asAdmin((db) =>
    db.query(
      `insert into messages (conversation_id, sender_id, kind, body, created_at)
       select $1, case when n % 3 = 0 then $2::uuid else $3::uuid end, 'text',
              'Older message number ' || n || case when n % 4 = 0 then ', a longer one that takes two lines on a phone' else '' end,
              now() - make_interval(hours => (131 - n) / 2) from generate_series(1, 130) n`,
      [direct, api.agrim.userId, api.sam.userId],
    ),
  );
  await openChat(agrim, direct);
  await inThread(agrim, 'Older message number 130', { exact: false }).first().waitFor();
  await gone(agrim, agrim.button('Go to the newest message'), 'the button at the newest message');
  await thread(agrim).hover();
  for (let i = 0; i < 6; i++) {
    await agrim.page.mouse.wheel(0, -500);
    await sleep(120);
  }
  await agrim.button('Go to the newest message').waitFor();
  await sleep(600);
  await R.shot(agrim.page, 'scrolled-up');
  const place = () => agrim.page.evaluate(() => [...document.querySelectorAll('[role=log] *')].find((e) => /^Older message number/.test(e.textContent ?? '') && !e.children.length && e.getBoundingClientRect().top > 200)?.getBoundingClientRect().top);
  const before = await place();
  await write(api.sam, direct, 'Something new from Sam');
  await agrim.button('New messages. Go to the newest').waitFor();
  expect(Math.abs((await place()) - before) < 2, `what I read moved by ${(await place()) - before}`);
  await R.shot(agrim.page, 'scrolled-up-new');
  await press(agrim, 'New messages. Go to the newest');
  await gone(agrim, agrim.button(/Go to the newest/), 'the button');
  const clear = async () => {
    const [latest, field] = [await inThread(agrim, 'Something new from Sam').boundingBox(), await composer(agrim).boundingBox()];
    return latest.y + latest.height < field.y;
  };
  expect(await waitFor(clear), 'the newest message is behind the composer');
  // All the way up: every page loads.
  await waitFor(async () => {
    await agrim.page.mouse.wheel(0, -3000);
    return inThread(agrim, 'Older message number 1').count();
  }, { timeout: 40000, step: 300 });
  expect(await inThread(agrim, 'Older message number 1').count(), 'the oldest page never loads');
  expect(await inThread(agrim, 'Yesterday').count(), 'no day between the messages');

  // The rows that one more message changes, of all of them.
  await agrim.page.evaluate(() => {
    // The rows stand side by side in the one box that holds the most.
    const rows = [...document.querySelectorAll('[role=log] *')].reduce((most, e) => (e.children.length > most.children.length ? e : most));
    window.changed = new Set();
    window.rowCount = rows.children.length;
    new MutationObserver((all) => all.forEach(({ target, addedNodes }) => {
      for (const node of target === rows ? addedNodes : [target]) window.changed.add([...rows.children].find((row) => row.contains(node)) ?? node);
    })).observe(rows, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await write(api.sam, direct, 'One more');
  await inThread(agrim, 'One more').waitFor();
  await sleep(1500);
  const [changed, all] = await agrim.page.evaluate(() => [window.changed.size, window.rowCount]);
  expect(all > 130 && changed <= 2, `one new message changed ${changed} of ${all} rows`);
});

await R.check('held: an answer that is older than a message never takes it away', async () => {
  const row = agrim.button(/^(New\. )?Sam\./, { exact: false });
  for (const [who, say] of [
    ['Sam', (text) => write(api.sam, direct, text)],
    ['me', (text) => send(agrim, text)],
  ]) {
    await press(agrim, 'Back');
    await row.waitFor();
    // Every page was loaded in the check before. Now the chat is due for a read.
    await later(agrim, 40_000);
    const before = [];
    let answer;
    const held = new Promise((done) => (answer = done));
    const hold = async (route) => {
      const response = await route.fetch();
      before.push(route.request().postDataJSON().p_before ?? null);
      await held;
      await route.fulfill({ response }).catch(() => undefined);
    };
    await agrim.page.route('**/rpc/get_messages', hold);
    await agrim.tap(row, 'the row');
    expect(await waitFor(() => before.length > 0), 'opening the chat again read nothing: this checks nothing');
    const text = `Written meanwhile by ${who}`;
    await say(text);
    await inThread(agrim, text).waitFor();
    // Every frame from here on.
    await agrim.page.evaluate((words) => {
      window.missing = 0;
      const look = () => {
        if (!document.querySelector('[role=log]')?.textContent.includes(words)) window.missing += 1;
        requestAnimationFrame(look);
      };
      look();
    }, text);
    answer();
    await sleep(2500);
    const missing = await agrim.page.evaluate(() => window.missing);
    expect(missing === 0, `the message written by ${who} was off the screen for ${missing} frames`);
    expect(before.every((id) => id === null), `opening the chat again read ${before.length} pages`);
    await agrim.page.unroute('**/rpc/get_messages', hold);
  }
});

await R.check('missed: what came while the app was closed is there when the chat opens', async () => {
  // Priya has not opened her Chats list in this browser, so no list tells of the news either.
  await openChat(priya, group);
  await inThread(priya, 'Written in a tunnel').waitFor();
  await sleep(1500);
  await priya.page.goto('about:blank');
  await write(api.sam, group, 'While you were away');
  await openChat(priya, group);
  await inThread(priya, 'While you were away').waitFor();
});

await R.check('report: one message, with its words', async () => {
  await write(api.priya, group, 'Buy my coins now');
  await openChat(agrim, group);
  await inThread(agrim, 'Buy my coins now').waitFor();
  await inThread(agrim, 'Buy my coins now').hover();
  await agrim.tap(agrim.button("Options for Priya's message").last(), 'the message menu');
  await sees(agrim, 'Report message');
  await settle();
  await R.shot(agrim.page, 'message-menu');
  await agrim.tap(inDialog(agrim, 'Copy'), 'Copy');
  const slip = agrim.page.getByText(/^(Copied\.|That didn't copy\.)/).filter({ visible: true }).first();
  await slip.waitFor();
  await settle();
  const [words, over] = [await inThread(agrim, 'Buy my coins now').boundingBox(), await slip.boundingBox()];
  expect(words.y + words.height < over.y, 'the toast lies on the newest message');
  await R.shot(agrim.page, 'copied');
  await inThread(agrim, 'Buy my coins now').hover();
  await agrim.tap(agrim.button("Options for Priya's message").last(), 'the message menu');
  await agrim.tap(inDialog(agrim, /^Report message/), 'Report message');
  await sees(agrim, 'Report this message');
  expect(await dialog(agrim).getByText('Buy my coins now').count(), 'its words are not in the report');
  await settle();
  await R.shot(agrim.page, 'report-message');
  await dialog(agrim).getByRole('radio').first().click();
  // The block has a check of its own.
  await dialog(agrim).getByRole('checkbox').click();
  await agrim.tap(inDialog(agrim, 'Send report'), 'Send report');
  await sees(agrim, 'Report sent');
  await agrim.tap(inDialog(agrim, 'Done'), 'Done');
  await gone(agrim, dialog(agrim), 'the popup');
  expect(agrim.path() === `/chat/${group}`, `it left the chat for ${agrim.path()}`);
});

await R.check('block: somebody I am not connected to; the chat goes on', async () => {
  await call(env, api.priya, 'remove_connection', { p_contact: api.agrim.userId, p_both: true });
  await openChat(agrim, group);
  await press(agrim, 'More');
  await settle();
  await R.shot(agrim.page, 'menu-group');
  await agrim.tap(inDialog(agrim, 'People in this chat'), 'People in this chat');
  await agrim.tap(inDialog(agrim, 'Priya'), 'Priya');
  await sees(agrim, "You're not connected.");
  await settle();
  await R.shot(agrim.page, 'person');
  await agrim.tap(inDialog(agrim, /^Block Priya/), 'Block Priya');
  await sees(agrim, 'Block Priya?');
  await agrim.tap(inDialog(agrim, 'Block'), 'Block');
  await sees(agrim, 'Blocked Priya.');
  await gone(agrim, inThread(agrim, 'Buy my coins now'), 'her messages');
  await R.shot(agrim.page, 'blocked');
  await write(api.sam, group, 'Still here, both of you?');
  await inThread(agrim, 'Still here, both of you?').waitFor();
  await press(agrim, 'More');
  await gone(agrim, inDialog(agrim, /^Block Priya/), 'Block once more');
  await agrim.tap(inDialog(agrim, 'Cancel'), 'Cancel');
  await gone(agrim, dialog(agrim), 'the menu');
});

await R.check('leave: it asks; the chat stays readable, without a composer', async () => {
  await press(agrim, 'More');
  await agrim.tap(inDialog(agrim, /^Leave chat/), 'Leave chat');
  await sees(agrim, 'Leave this chat?');
  await agrim.tap(inDialog(agrim, 'Leave chat'), 'Leave chat');
  expect(await waitFor(() => agrim.path() === '/inbox'), `it leads to ${agrim.path()}`);
  await inThread(sam, 'Agrim left the chat.', { exact: false }).or(sam.page.getByText('Agrim left', { exact: false })).first().waitFor();
  await agrim.goto(`/chat/${group}`, { ready: () => agrim.seen('You left this chat. You can still read it.') });
  await inThread(agrim, 'Still here, both of you?').waitFor();
  await gone(agrim, composer(agrim), 'a composer');
  await settle();
  await R.shot(agrim.page, 'left');
});

await R.check('loading: whose chat it is, before the chat is here', async () => {
  // What was read before is gone from the device.
  await sam.page.evaluate(() => localStorage.removeItem('meshfolk-query-cache'));
  await chats(sam);
  const slow = async (route) => {
    await sleep(4000);
    await route.continue().catch(() => undefined);
  };
  const row = sam.button(/^(New\. )?Agrim and Priya\./, { exact: false });
  await row.waitFor();
  await sam.page.route('**/rpc/get_chat', slow);
  await sam.tap(row, 'the row');
  await sam.page.getByRole('heading', { name: 'Agrim and Priya', level: 1 }).waitFor({ timeout: 3000 });
  expect((await composer(sam).count()) === 0, 'the chat was here already: this checks nothing');
  await sleep(700);
  await R.shot(sam.page, 'loading');
  await composer(sam).waitFor({ timeout: 20000 });
  await sam.page.unroute('**/rpc/get_chat', slow);
});

await R.check('gone: the other person has just deleted their account', async () => {
  const withRavi = await call(env, api.sam, 'open_direct_chat', { p_contact: api.ravi.userId });
  await write(api.ravi, withRavi, 'See you soon');
  await openChat(sam, withRavi);
  await inThread(sam, 'See you soon').waitFor();
  // The phone has not heard of it yet as I press Send.
  let hear;
  const heard = new Promise((done) => (hear = done));
  const late = async (route) => {
    await heard;
    await route.continue().catch(() => undefined);
  };
  await sam.page.route('**/rpc/get_chat', late);
  await call(env, api.ravi, 'delete_account');
  const answer = sam.page.waitForResponse((res) => res.request().method() === 'POST' && res.url().includes('/rest/v1/messages'));
  await send(sam, 'Are you still coming?');
  expect((await answer).status() === 403, 'the message was taken: this checks nothing');
  hear();
  await sees(sam, "Your chat with Ravi is gone. New messages can't be sent there.");
  await sam.page.unroute('**/rpc/get_chat', late);
  await gone(sam, sam.button('More'), 'a menu about somebody who is gone');
  await settle();
  await R.shot(sam.page, 'gone');
  await press(sam, 'Go back');
  expect(await waitFor(() => sam.path() === '/inbox'), `it leads to ${sam.path()}`);
  await gone(sam, sam.button(/Ravi/, { exact: false }), 'the chat in the list');
});

await R.check('keyboard: a message, its menu, the composer', async () => {
  await openChat(priya, group);
  await inThread(priya, 'Still here, both of you?').waitFor();
  const order = [];
  for (let i = 0; i < 60 && (await focused(priya)) !== 'Message'; i++) {
    await priya.page.keyboard.press('Tab');
    order.push(await focused(priya));
  }
  expect(order.includes("Options for Sam's message"), `Tab goes ${order.slice(-8).join(' | ')}`);
  expect((await focused(priya)) === 'Message', `Tab never reaches the composer: ${order.slice(-3).join(' | ')}`);
  await priya.page.keyboard.type('Yes, here');
  await priya.page.keyboard.press('Enter');
  await inThread(priya, 'Yes, here').waitFor();
});

await R.check('look: both sizes, both schemes, 200% text, any script', async () => {
  const long = 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft';
  for (const [who, body] of [
    [api.sam, 'שלום Priya, מה שלומך היום? זה טקסט מימין לשמאל.'],
    [api.priya, '🎉🎉🎉'],
    [api.sam, `${long} https://example.com/a/very/long/path/that/never/ends/and/goes/on?with=many&words=in&it=yes`],
    [api.priya, 'مرحبا سام، شكرا جزيلا'],
    [api.sam, 'See you on Thursday 👋'],
  ]) await write(who, group, body);
  const states = { priya: await priya.ctx.storageState(), sam: await sam.ctx.storageState() };
  for (const [name, w, h, dark, scale] of [
    ['390-light', 390, 844, false, 1],
    ['390-dark', 390, 844, true, 1],
    ['320-light', 320, 568, false, 1],
    ['320-dark', 320, 568, true, 1],
    ['390-200', 390, 844, false, 2],
    ['320-200', 320, 568, false, 2],
  ]) {
    for (const [who, route, ready, label] of [
      ['sam', '/inbox?segment=chats', 'You introduced them', 'list'],
      ['priya', `/chat/${group}`, 'See you on Thursday 👋', 'thread'],
    ]) {
      const ctx = await browser.newContext({ storageState: states[who], viewport: { width: w, height: h }, colorScheme: dark ? 'dark' : 'light' });
      if (scale !== 1) await ctx.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = `${16 * s}px`)), scale);
      const p = await ctx.newPage();
      await p.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await p.getByText(ready, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 40000 });
      await sleep(1000);
      await R.shot(p, `${name}-${label}`);
      expect((await wide(p)) <= 0, `${name} ${label} sticks out by ${await wide(p)}`);
      if (label === 'thread') {
        const out = await p.evaluate(() => [...document.querySelectorAll('[role=log] *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).length);
        expect(out === 0, `${name}: ${out} things in the thread stick out`);
        await p.getByRole('button', { name: 'More', exact: true }).click();
        await p.getByRole('dialog').waitFor();
        await sleep(600);
        await R.shot(p, `${name}-menu`);
      }
      await ctx.close();
    }
  }
});

for (const p of [agrim, sam, priya]) for (const line of p.logs) R.note(line);
await browser.close();
process.exit(R.finish() ? 0 : 1);
