// Remember people, in a real browser: my private line about someone, our story, and finding
// people by both.
//
//   node tests/e2e/memory.mjs [--base=http://localhost:8081] [--out=<dir>]
//
// World memory (--demo=accepted: Agrim met Sam, Dev, Noor and Kai, and Sam introduced him to
// Priya) and world memempty (nobody has met anybody).
//
// people   The months, "Introduced to you", search over names, tags and notes, and the empty list.
// person   Sam's page: its headings, one left edge, "Ask for help" as the filled button beside Message
//          and as wide, the story. Once asked, it says so and Message is the filled one;
//          after it, one line says when I may ask again.
// note     A line is saved, is there after a reload, stands under the name in People, and never
//          reaches Sam: not on his screen and not in anything his browser received. Back, another
//          screen, Escape and a tab that is left save it too; only Cancel throws it away.
// offline  A line written without a network shows at once, survives closing the app, and is on
//          the server once the network is back. Written twice, only the last one is sent. The
//          app opened again without a network still shows it, on the page and in a search. "Saved"
//          and "Kept on this device" never show together.
// trouble  A slow server never holds up "Saved". When the page itself cannot load, the person is
//          drawn from the list and a line being written stays.
// again    Sam and Agrim meet again: the open page gets the new line by itself.
// intro    Priya's page: how to connect fully, "Show my code", and Report and Block in the menu.
//          After the block she is gone from People, and so is Kai after a removal.
// first    FirstNote (from the gallery) in a popup at 320x568 and above a keyboard: closed and
//          without focus until tapped, "Say hello" always in view, the same place for the next
//          person in one tap, and never the words of the line on the screen afterwards.
// link     Two people who connected by a link: the story says so, and nothing of having met.
// look     Screenshots at 390x844 and 320x568, light and dark, and with 200% text; nothing may
//          stick out sideways, and the two buttons keep one line.
//
// Prints one line per check, saves numbered screenshots and results.json into --out, exits 1 if a
// check failed. Needs the app at --base (`npm run web`), the local Supabase stack and Chromium.
import { execSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright';

import { parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { signIn } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const R = createReport(path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-memory-${Date.now().toString(36)}`))));
const env = readEnv();
const seed = (world, mode) => execSync(`npm --prefix tests/backend run seed -- --world=${world} ${mode}`, { cwd: repoRoot, stdio: 'pipe' });

const NOTE = 'Design Night, by the coffee. Keeps bees on the roof.';
const LATER = 'The Tuesday run along the canal';
const KEPT = "Kept on this device. We'll save it online as soon as we can.";

seed('memory', '--demo=accepted');
seed('memempty', '');
const browser = await chromium.launch();
const person = async (name, world, options = {}) => {
  const p = await new Person({ browser, base, env, name, email: `${world}.${name.toLowerCase()}@meshfolk.test`, password: 'meshfolk-dev', ...options }).open();
  await signIn(p);
  expect(await waitFor(() => p.path() === '/network', { timeout: 30000 }), `${name} did not reach Network`);
  return p;
};
const agrim = await person('Agrim', 'memory');
const sam = await person('Sam', 'memory', { record: true });
const page = agrim.page;
const contacts = async () => (await agrim.rpc('get_network')).body;
const id = Object.fromEntries((await contacts()).map((c) => [c.first_name, c.id]));
const saved = async (name) => (await contacts()).find((c) => c.first_name === name)?.note ?? null;

const row = (name) => agrim.role('button', new RegExp(`^${name}\\b`), { exact: false });
const names = () => page.locator('[aria-label]').filter({ visible: true }).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
const slip = (p = page) => p.getByRole('button', { name: /^Your private line\./ }).filter({ visible: true });
const field = (p = page) => p.getByLabel('Your private line', { exact: true }).filter({ visible: true });
const openPeople = () => agrim.goto('/network/people', { ready: () => agrim.seen('People') });
const openPerson = (name, route = 'person') => agrim.goto(`/${route}/${id[name]}`, { ready: () => agrim.seen('Your story') });
/** The buttons at the foot, from the left. `dark`: the filled one, in the light scheme. */
const foot = () =>
  page.evaluate(() => {
    const shown = [...document.querySelectorAll('button')].filter((b) => b.offsetParent);
    const row = shown.find((b) => b.innerText.trim() === 'Message')?.getBoundingClientRect();
    const list = shown.filter((b) => row && Math.abs(b.getBoundingClientRect().top - row.top) < 2);
    return list
      .sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left)
      .map((b) => {
        const fill = getComputedStyle(b).backgroundColor;
        return { label: b.innerText.trim(), name: b.getAttribute('aria-label') ?? b.innerText.trim(), width: b.getBoundingClientRect().width, fill, dark: fill !== 'rgba(0, 0, 0, 0)' && Number(fill.match(/\d+/)?.[0]) < 100 };
      });
  });
const heading = (name) => page.getByRole('heading', { name, exact: true }).filter({ visible: true }).count();
const wide = (p) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
async function write(words) {
  await agrim.tap(slip(), 'the private line');
  await field().fill(words);
  await agrim.tap(agrim.button('Save your private line'), 'Save');
}

await R.check('person: what Sam can help with, one filled button, our story', async () => {
  await openPerson('Sam');
  expect(await heading('Come to Sam for'), 'no heading "Come to Sam for"');
  expect(await heading('Your story'), 'no heading "Your story"');
  const [message, ask] = await foot();
  expect(message.label === 'Message' && ask.label === 'Ask for help' && ask.name === 'Ask Sam for help', JSON.stringify([message, ask]));
  expect(ask.fill !== message.fill && ask.dark, `the filled one is not the ask: ${message.fill}, ${ask.fill}`);
  expect(Math.abs(ask.width - message.width) <= 1, `${message.width} and ${ask.width} wide`);
  const edges = await page.evaluate(() => {
    const left = (el) => Math.round(el.getBoundingClientRect().left);
    const heads = [...document.querySelectorAll('h1, h2')].filter((el) => el.offsetParent).map(left);
    return [...heads, left(document.querySelector('[aria-label^="Your private line."]')), left(document.querySelector('[role=list][aria-label^="Your story"]'))];
  });
  expect(new Set(edges).size === 1, `left edges at ${edges}`);
  expect(await page.getByRole('listitem', { name: /^Met in person, / }).count(), 'the story does not say when we met');
  expect(await agrim.seen('Only you see this'), 'the line does not say who sees it');
  await R.shot(page, 'person-sam');
});

await R.check('note: saved, there after a reload, and under the name in People', async () => {
  await write(NOTE);
  expect(await agrim.waitSeen('Saved'), 'no "Saved"');
  expect((await saved('Sam')) === NOTE, `the server has ${await saved('Sam')}`);
  await R.shot(page, 'person-sam-note');
  await openPerson('Sam');
  expect(await agrim.waitSeen(NOTE), 'gone after a reload');
  await openPeople();
  expect(await agrim.waitSeen(NOTE), 'not in People');
  await R.shot(page, 'people-note');
});

await R.check('note: whatever ends the writing saves it, and only Cancel throws it away', async () => {
  const start = async (words) => {
    await agrim.tap(slip(), 'the private line');
    await field().fill(words);
  };
  const kept = async (words, how) => expect(await waitFor(async () => (await saved('Kai')) === words), `${how}: the server has ${await saved('Kai')}`);
  await openPeople();
  await agrim.tap(row('Kai'), 'Kai');
  await start('  Left   with Back ');
  await agrim.tap(agrim.button('Back'), 'Back');
  await kept('Left with Back', 'Back');
  await agrim.tap(row('Kai'), 'Kai');
  expect(await agrim.waitSeen('Left with Back'), 'not there on the way back');
  await start('Thrown away');
  await agrim.tap(agrim.button('Cancel'), 'Cancel');
  await start('Closed with Escape');
  await page.keyboard.press('Escape');
  await kept('Closed with Escape', 'Escape');
  await start('Off to the chat');
  await agrim.tap(agrim.button('Message'), 'Message');
  await kept('Off to the chat', 'another screen');
  await page.goBack();
  expect(await waitFor(async () => (await slip().count()) === 1), 'the field is still open');
  // The tab is left with the words in the field; Cancel on the way back still takes them back.
  const hide = (on) => page.evaluate((hidden) => {
    for (const [key, value] of [['hidden', hidden], ['visibilityState', hidden ? 'hidden' : 'visible']]) Object.defineProperty(document, key, { value, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  }, on);
  await start('Looking something up');
  await hide(true);
  await kept('Looking something up', 'another tab');
  await hide(false);
  expect((await field().inputValue()) === 'Looking something up', 'the field closed');
  await agrim.tap(agrim.button('Cancel'), 'Cancel');
  await kept('Off to the chat', 'Cancel');
  await agrim.rpc('set_note', { p_contact: id.Kai, p_body: '' });
});

await R.check('note: Sam never receives it', async () => {
  await sam.goto(`/person/${(await agrim.session()).userId}`, { ready: () => sam.seen('Your story') });
  await sleep(1500);
  expect(!(await sam.bodyText()).includes('bees'), "it is on Sam's screen");
  expect(sam.received.some((r) => r.url.includes('get_profile')), "nothing of Sam's was recorded");
  expect(!sam.received.some((r) => r.body.includes('bees')), 'it reached his browser');
});

await R.check('people: months, then who I was introduced to', async () => {
  await openPeople();
  expect(await row('Priya').count(), 'no Priya');
  const heads = await page.getByRole('heading', { level: 2 }).filter({ visible: true }).allInnerTexts();
  expect(heads.at(-1) === 'Introduced to you' && heads.length >= 2, heads.join(' | '));
  expect((await names()).includes('Priya. Introduced by Sam'), 'Priya without "Introduced by Sam"');
  return heads.join(', ');
});

await R.check('people: finds names, tags and my own words', async () => {
  const search = page.getByLabel('Find someone by name, tag or your private line about them');
  const found = async (words) => {
    await search.fill(words);
    await sleep(300);
    return (await page.getByRole('button', { name: /^(Sam|Dev|Noor|Kai|Priya)\b/ }).filter({ visible: true }).evaluateAll((els) => els.map((e) => e.getAttribute('aria-label').split('.')[0]))).join();
  };
  expect((await found('sam')) === 'Sam,Priya', `sam: ${await found('sam')}`);
  expect((await found('POSTGRES')) === 'Dev', `postgres: ${await found('POSTGRES')}`);
  expect((await found('bees')) === 'Sam', `bees: ${await found('bees')}`);
  await R.shot(page, 'people-search');
  expect((await found('zzz')) === '', 'zzz finds somebody');
  expect(await agrim.seen('Nothing in names, tags or your private lines.'), 'nothing says so');
});

await R.check('offline: a line shows at once, and only the last one is sent when the network is back', async () => {
  await openPerson('Dev');
  await agrim.ctx.setOffline(true);
  await write('At the harbour');
  const both = await page.evaluate(async (line) => {
    const seen = new Set();
    for (let i = 0; i < 40; i += 1) {
      const words = document.body.innerText;
      seen.add(`${/^Saved$/m.test(words) ? 'Saved' : ''}+${words.includes(line) ? 'Kept' : ''}`);
      await new Promise((done) => setTimeout(done, 80));
    }
    return [...seen];
  }, KEPT);
  expect(!both.includes('Saved+Kept'), `both lines at once: ${both}`);
  expect(await agrim.waitSeen(KEPT), 'it does not say where the line is');
  await R.shot(page, 'person-dev-offline');
  await write(LATER);
  expect(await agrim.waitSeen(LATER), 'the second line does not show');
  expect((await saved('Dev')) === null, 'the server has it already');
  await agrim.ctx.setOffline(false);
  expect(await waitFor(async () => (await saved('Dev')) === LATER), `the server has ${await saved('Dev')}`);
  expect(await agrim.waitGone(KEPT), 'it still says "Kept on this device"');
});

await R.check('offline: a line survives closing the app', async () => {
  await openPerson('Noor');
  await agrim.ctx.setOffline(true);
  await write(LATER);
  expect(await agrim.waitSeen(KEPT), 'not kept');
  expect((await saved('Noor')) === null, 'the server has it already');
  await sleep(500);
  await page.goto('about:blank');
  await agrim.ctx.setOffline(false);
  await openPeople();
  expect(await waitFor(async () => (await saved('Noor')) === LATER), 'never sent');
});

await R.check('offline: opened again without a network, the line is on the page and in a search', async () => {
  // The app itself still loads, as it does on a phone: only the server is out of reach.
  const ctx = await browser.newContext({ storageState: await agrim.ctx.storageState(), viewport: { width: 390, height: 844 } });
  const p = await ctx.newPage();
  let away = false;
  await ctx.route(/\/(rest|auth)\/v1\//, (r) => (away ? r.abort('internetdisconnected') : r.continue()));
  const open = async (route, ready) => {
    await p.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await p.getByText(ready, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 40000 });
  };
  await open(`/person/${id.Kai}`, 'Your story');
  await sleep(1500);
  away = true;
  await slip(p).click();
  await field(p).fill('Sold me a bicycle bell');
  await p.getByRole('button', { name: 'Save your private line' }).click();
  await p.getByText(KEPT).waitFor({ timeout: 15000 });
  await p.goto('about:blank');
  await open(`/person/${id.Kai}`, 'Sold me a bicycle bell');
  await R.shot(p, 'person-kai-reopened-offline');
  await open('/network/people', 'People');
  await p.getByLabel('Find someone by name, tag or your private line about them').fill('bicycle');
  await p.getByRole('button', { name: /^Kai\..*Your private line: Sold me a bicycle bell/ }).waitFor();
  expect((await saved('Kai')) === null, 'the server has it already');
  away = false;
  expect(await waitFor(async () => (await saved('Kai')) === 'Sold me a bicycle bell', { timeout: 45000 }), 'never sent');
  await agrim.rpc('set_note', { p_contact: id.Kai, p_body: '' });
  await ctx.close();
});

await R.check('trouble: a slow server never holds up "Saved"', async () => {
  await openPerson('Noor');
  const slow = /rpc\/set_note/;
  await page.route(slow, async (r) => {
    await sleep(6000);
    await r.continue();
  });
  await write('Slow line');
  const from = Date.now();
  expect(await agrim.waitSeen('Saved', 3000), 'no "Saved" within 3 seconds');
  const ms = Date.now() - from;
  expect(await waitFor(async () => (await saved('Noor')) === 'Slow line', { timeout: 15000 }), 'never sent');
  await page.unroute(slow);
  return `${ms} ms`;
});

await R.check('trouble: when the page cannot load, a line being written stays', async () => {
  await openPeople();
  await page.evaluate(() => localStorage.removeItem('meshfolk-query-cache'));
  await openPeople();
  const broken = /rpc\/get_(profile|story)/;
  await page.route(broken, (r) => r.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' }));
  await agrim.tap(row('Dev'), 'Dev');
  await agrim.tap(slip(), 'the private line');
  await field().fill('Half a thou');
  // Past the last retry of the page.
  await sleep(9000);
  expect((await field().inputValue()) === 'Half a thou', 'the words are gone');
  expect(await agrim.button('Message').count(), 'no Message');
  await R.shot(page, 'person-dev-trouble');
  await page.unroute(broken);
});

await R.check('note: taken away again', async () => {
  await openPerson('Noor');
  await write('');
  expect(await waitFor(async () => (await saved('Noor')) === null), 'still there');
});

await R.check('again: we meet another day, and the page says so by itself', async () => {
  await openPerson('Sam');
  // The live channel is up a moment after the page is.
  await sleep(3000);
  const code = await agrim.rpc('create_qr_token');
  const met = await sam.rpc('redeem_qr_token', { p_token: code.body.token });
  expect(met.ok, JSON.stringify(met.body));
  expect(await waitFor(() => page.getByRole('listitem', { name: 'Met again, Today' }).count()), 'no "Met again, Today"');
  await sleep(600);
  await R.shot(page, 'person-sam-again');
  await agrim.closePopups();
});

await R.check('person: Message opens our chat, the ask opens its popup', async () => {
  await agrim.tap(agrim.button('Message'), 'Message');
  expect(await waitFor(() => agrim.path().startsWith('/chat/')), `at ${agrim.path()}`);
  await openPerson('Dev');
  await agrim.tap(agrim.button('Ask Dev for help'), 'Ask');
  expect(await waitFor(async () => (await agrim.dialogs()) === 1), 'no popup');
  await R.shot(page, 'person-ask');
  await agrim.closePopups();
  const sent = await agrim.rpc('create_intro_request', { p_mutual: id.Dev, p_message: 'Do you know someone who can look at my database?' });
  expect(sent.ok, JSON.stringify(sent.body));
  await openPerson('Dev');
  expect(await waitFor(async () => (await foot())[1]?.label === 'Asked, waiting'), 'it does not say that he was asked');
  const [message, asked] = await foot();
  expect(message.dark && !asked.dark, 'Message is not the filled one now');
  await R.shot(page, 'person-asked');
  await agrim.tap(agrim.button('Asked, waiting for Dev'), 'Asked, waiting');
  expect(await waitFor(async () => (await agrim.dialogs()) === 1), 'no popup with the ask');
  await agrim.closePopups();
  expect((await agrim.rpc('cancel_intro_request', { p_request: sent.body })).ok, 'the ask was not stopped');
  await openPerson('Dev');
  expect(await waitFor(async () => /^Ask again .*at /m.test(await agrim.bodyText())), 'it does not say when I may ask again');
  expect((await foot()).map((b) => b.label).join() === 'Message', 'a button that does nothing');
  await R.shot(page, 'person-ask-again');
});

await R.check('intro: how to connect fully, and the way to my code', async () => {
  await openPerson('Priya', 'intro');
  expect(await agrim.seen('Introduced by Sam'), 'not who introduced us');
  expect(await agrim.seen("When you meet, scan each other's code. Then you're fully connected."), 'not how to connect');
  expect(await waitFor(() => agrim.button('Open group chat').count()), 'no group chat');
  await R.shot(page, 'intro-priya');
  await agrim.tap(agrim.button('Show my code'), 'Show my code');
  expect(await waitFor(() => agrim.path() === '/meet'), `at ${agrim.path()}`);
});

await R.check('look: both sizes, both schemes, 200% text', async () => {
  const state = await agrim.ctx.storageState();
  for (const [name, w, h, dark, scale] of [
    ['390-light', 390, 844, false, 1],
    ['390-dark', 390, 844, true, 1],
    ['320-light', 320, 568, false, 1],
    ['320-dark', 320, 568, true, 1],
    ['390-200', 390, 844, false, 2],
    ['320-200', 320, 568, false, 2],
  ]) {
    const ctx = await browser.newContext({ storageState: state, viewport: { width: w, height: h }, colorScheme: dark ? 'dark' : 'light' });
    if (scale !== 1) await ctx.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = `${16 * s}px`)), scale);
    const p = await ctx.newPage();
    for (const [route, ready] of [['/network/people', 'Priya'], [`/person/${id.Sam}`, 'Your story'], [`/intro/${id.Priya}`, 'Your story']]) {
      await p.goto(base + route, { waitUntil: 'domcontentloaded', timeout: 90000 });
      await p.getByText(ready, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 40000 });
      await sleep(900);
      expect((await wide(p)) <= 0, `${name} ${route} sticks out by ${await wide(p)}`);
      const shot = `${name}${route.replace(/[0-9a-f-]{36}/, '').replace(/\W+/g, '-').replace(/-$/, '')}`;
      await R.shot(p, shot);
      if (!route.startsWith('/network')) {
        const foot = route.startsWith('/person') ? ['Message', 'Ask Sam for help'] : ['Show my code', 'Open group chat'];
        for (const label of scale === 1 ? foot : []) {
          const box = await p.getByRole('button', { name: label, exact: true }).filter({ visible: true }).boundingBox();
          expect(box?.height <= 57, `${name}: "${label}" takes two lines`);
        }
        await p.getByRole('list', { name: /^Your story/ }).scrollIntoViewIfNeeded();
        await R.shot(p, `${shot}-story`);
      }
    }
    await ctx.close();
  }
});

await R.check('first: never in the way of "Say hello", and the next person in one tap', async () => {
  const ctx = await browser.newContext({ storageState: await agrim.ctx.storageState(), viewport: { width: 320, height: 568 } });
  const p = await ctx.newPage();
  const inView = async (label) => {
    const box = await p.getByRole('dialog').getByRole('button', { name: label, ...(typeof label === 'string' && { exact: true }) }).boundingBox();
    return box && box.y >= 0 && box.y + box.height <= p.viewportSize().height;
  };
  const open = async (name) => {
    await p.setViewportSize({ width: 320, height: 568 });
    await p.goto(`${base}/dev/gallery?only=FirstNote&open=1&contact=${id[name]}`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await p.getByRole('dialog').getByText('Where did you meet?').waitFor({ timeout: 40000 });
    await sleep(700);
    expect(await inView('Say hello'), `"Say hello" out of view for ${name}`);
  };
  await open('Noor');
  expect(!(await p.evaluate(() => ['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName))), 'it took focus by itself');
  await R.shot(p, 'first-closed');
  await p.getByRole('dialog').getByRole('button', { name: /^Where did you meet/ }).click();
  await p.setViewportSize({ width: 320, height: 300 });
  await sleep(500);
  expect((await inView('Say hello')) && (await inView(/^Save your (note|private line)$/)), 'a button is under the keyboard');
  await R.shot(p, 'first-open-keyboard');
  await p.keyboard.type('Harbour market, she sold me a lamp');
  await p.keyboard.press('Enter');
  await p.getByRole('dialog').getByText('Saved. Only you see this.').waitFor();
  expect(!(await p.evaluate(() => document.body.innerText)).includes('lamp'), 'the words stay on the screen');
  await open('Kai');
  await R.shot(p, 'first-next-person');
  await p.getByRole('dialog').getByRole('button', { name: 'Same place as before', exact: true }).click();
  await p.getByRole('dialog').getByText('Saved. Only you see this.').waitFor();
  expect(await waitFor(async () => (await saved('Kai')) === 'Harbour market'), `the server has ${await saved('Kai')}`);
  await ctx.close();
});

await R.check('intro: Report and Block; after a block she is gone', async () => {
  await openPeople();
  await agrim.tap(row('Priya'), 'Priya');
  await agrim.tap(agrim.button('More'), 'More');
  expect(await agrim.button(/^Report Priya/, { exact: false }).count(), 'no Report');
  await R.shot(page, 'intro-menu');
  await agrim.tap(page.getByRole('dialog').getByRole('button', { name: /^Block Priya/ }), 'Block');
  await sleep(600);
  await agrim.tap(page.getByRole('dialog').getByRole('button', { name: 'Block', exact: true }), 'Block, confirmed');
  expect(await waitFor(() => agrim.path() === '/network/people'), `at ${agrim.path()}`);
  expect(await waitFor(async () => (await row('Priya').count()) === 0), 'still in People');
});

await R.check('person: Report opens, and after a removal he is gone', async () => {
  await agrim.tap(row('Kai'), 'Kai');
  await agrim.tap(agrim.button('More'), 'More');
  await agrim.tap(page.getByRole('dialog').getByRole('button', { name: /^Report Kai/ }), 'Report');
  expect(await waitFor(() => page.getByRole('dialog').getByRole('button', { name: 'Send report' }).count()), 'no report form');
  await sleep(500);
  await agrim.closePopups();
  await agrim.tap(agrim.button('More'), 'More');
  await agrim.tap(page.getByRole('dialog').getByRole('button', { name: /^Remove from network/ }), 'Remove from network');
  await sleep(600);
  await agrim.tap(page.getByRole('dialog').getByRole('button', { name: 'Remove', exact: true }), 'Remove');
  expect(await waitFor(() => agrim.path() === '/network/people'), `at ${agrim.path()}`);
  expect(await waitFor(async () => (await row('Kai').count()) === 0), 'still in People');
});

await R.check('people: with nobody in it, the way to my code', async () => {
  const p = await person('Agrim', 'memempty');
  await p.goto('/network/people', { ready: () => p.seen('No connections yet') });
  await R.shot(p.page, 'people-empty');
  await p.tap(p.button('Show my code'), 'Show my code');
  expect(await waitFor(() => p.path() === '/meet'), `at ${p.path()}`);
  await p.close();
});

await R.check('link: two people who connected by a link did not "meet in person"', async () => {
  const [me, she] = [await person('Agrim', 'memempty'), await person('Priya', 'memempty')];
  const { token } = (await me.rpc('create_qr_token')).body;
  const claim = await she.rpc('claim_qr_token', { p_token: token });
  const asked = await she.rpc('ask_to_connect', { p_claim: claim.body.claim });
  expect(asked.ok, JSON.stringify([claim.body, asked.body]));
  const [waiting] = (await me.rpc('get_link_asks')).body;
  expect((await me.rpc('answer_link_ask', { p_id: waiting.id, p_accept: true })).ok, 'the yes was refused');
  const [priya] = (await me.rpc('get_network')).body;
  await me.goto(`/person/${priya.id}`, { ready: () => me.seen('Your story') });
  expect(await waitFor(() => me.page.getByRole('listitem', { name: 'Connected by link, Today' }).count()), 'no "Connected by link, Today"');
  expect(!(await me.seen('Met in person')), 'it says that they met in person');
  await R.shot(me.page, 'person-link');
  await Promise.all([me.close(), she.close()]);
});

const problems = [agrim, sam].flatMap((p) => p.logs).filter((line) => /pageerror/.test(line));
for (const line of problems) R.note(line);
await browser.close();
process.exit(R.finish() ? 0 : 1);
