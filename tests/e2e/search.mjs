// Asking, from the first word to the thread that reaches Sam, in a real browser. What the search finds
// and what it never says is in network.mjs, the rules of an open ask are in asks.mjs.
//
//   node tests/e2e/search.mjs [--base=http://localhost:8081] [--out=<dir>] [--only=rows,words,send,...]
//
// World searchrun (--demo=accepted --limits: Agrim met Sam, Dev, Noor and Kai; Sam introduced him to
// Priya; Dev knows Jun and Lena). Here Noor and Kai know product designers too, and Noor is called Sam.
//
// rows     Everybody who may know someone, one thread each, whole after a second. The first way to ask
//          is filled and no other.
// words    What I wrote for Dev and did not send is there again: after the X, and on Dev's page. A new
//          search starts with its own draft, and an emptied field with the draft again.
// send     The thread to Jun draws itself, the words stay in the field until the popup is gone, and
//          Inbox never says "Nothing here yet": also when it answers late, and with Reduce Motion.
// mine     My private line finds its person and is marked as mine. Two people of one name are told
//          apart. A sentence is found once this phone has read that person's page.
// held     When I may ask nobody right now, "Ask someone anyway" is not offered, and the list of people
//          ends with "Keep looking".
// limit    Too many searches: calm words of their own, and no "Try again".
// many     150 people: a letter in People keeps the rows it draws few.
// look     390x844 and 320x568, light and dark, and 200% text, with a very long name: nothing is wider
//          than the window, and no hint in a field is cut.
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
const R = createReport(path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-search-${Date.now().toString(36)}`))));
const only = args.only ? String(args.only).split(',') : null;
/** One check, named "<part>: ...". */
const check = async (name, fn) => {
  if (!only || only.includes(name.split(':')[0])) await R.check(name, fn);
};
const env = readEnv();
const PASSWORD = 'meshfolk-dev';
const WORLD = 'searchrun';
const LONG = 'Maximiliana-Konstantina';
const mail = (name) => `${WORLD}.${name.toLowerCase()}@meshfolk.test`;

// An earlier run left two people under other names. Put back here: the seed would do it through the
// app's own function, which allows 3 new names in 30 days.
for (const name of ['Noor', 'Kai'])
  await asAdmin((db) => db.query('update public.profiles p set first_name = $2 from auth.users u where u.id = p.id and u.email = $1', [mail(name), name]));
execSync(`npm --prefix tests/backend run seed -- --world=${WORLD} --demo=accepted --limits`, { cwd: repoRoot, stdio: 'pipe' });
// The seed leaves the asks that were kept.
await asAdmin((db) => db.query('delete from public.kept_asks k using auth.users u where u.id = k.user_id and u.email like $1', [`${WORLD}.%`]));
const as = Object.fromEntries(await Promise.all(['Agrim', 'Sam', 'Dev', 'Noor', 'Kai', 'Jun', 'Lena'].map(async (n) => [n, await session(env, mail(n), PASSWORD)])));
const rename = (who, name) => asAdmin((db) => db.query('update public.profiles set first_name = $2 where id = $1', [as[who].userId, name]));
for (const [a, b] of [['Noor', 'Jun'], ['Noor', 'Lena'], ['Kai', 'Jun']]) await meet(env, as[a], as[b]);
await rename('Noor', 'Sam');
await call(env, as.Agrim, 'set_note', { p_contact: as.Sam.userId, p_body: 'Keeps bees on her roof' });
const SENTENCE = 'Paints lighthouses at the weekend.';
await asAdmin((db) => db.query('update public.profiles set bio = $2 where id = $1', [as.Kai.userId, SENTENCE]));

const browser = await chromium.launch();
const person = async (name, options = {}, before = async () => {}) => {
  const p = await new Person({ browser, base, env, name, email: mail(name), password: PASSWORD, scale: 1, ...options }).open();
  await before(p.page);
  await signIn(p);
  expect(await waitFor(() => p.path() === '/network', { timeout: 30000 }), `${name} did not reach Network`);
  await settled(p);
  return p;
};
/** What came of an introduction may stand over the page first. */
const settled = async (p) => {
  await sleep(1500);
  await p.closePopups();
};
const bar = (p) => p.page.getByLabel('Search your network', { exact: true }).filter({ visible: true });
const type = async (p, words) => {
  if ((await bar(p).count()) === 0) await p.goto('/network', { ready: () => bar(p).count() });
  await bar(p).click();
  await bar(p).fill(words);
};
const field = (p) => p.page.getByRole('dialog').getByRole('textbox').first();
const closed = (p) => waitFor(async () => (await p.dialogs()) === 0, { timeout: 5000 });
/** Every hand-drawn thread on screen: how much of it is still to be drawn, in px. */
const undrawn = (p) =>
  p.page.evaluate(() =>
    [...document.querySelectorAll('svg path[stroke-dashoffset]')]
      .filter((el) => el.checkVisibility() && el.getClientRects().length > 0)
      .map((el) => Math.round(Number(el.getAttribute('stroke-dashoffset')))));
const fakeStatus = (p, change) =>
  p.page.route(/rpc\/get_ask_status/, async (route) => {
    if (route.request().method() === 'OPTIONS') return route.continue();
    const res = await route.fetch();
    return route.fulfill({ response: res, json: { ...(await res.json()), ...change } });
  });

const agrim = await person('Agrim');
const page = agrim.page;

await check('rows: a thread to everybody who may be known, and one filled way to ask', async () => {
  await type(agrim, 'product design');
  expect(await agrim.waitSeen('Dev may know 2 people who can help'), (await agrim.bodyText()).slice(0, 300));
  expect(await agrim.seen('Kai may know someone who can help'), 'Kai is not there');
  await sleep(1200);
  await R.shot(page, 'rows');
  const threads = await undrawn(agrim);
  expect(threads.length === 3 && threads.every((left) => left === 0), `threads: ${threads}`);
  const ways = agrim.button(/^Ask (Dev|Sam|Kai)$/);
  const fills = await ways.evaluateAll((els) => els.map((el) => getComputedStyle(el).backgroundColor));
  expect(fills.length === 3 && fills[0] !== fills[1] && fills[1] === fills[2], fills.join(' | '));
});

await check('words: what I wrote for Dev is there again, and only for that ask and that person', async () => {
  const mine = 'Dev, I need somebody who draws screens for a small app.';
  await agrim.tap(agrim.button('Ask Dev'), 'Ask Dev');
  const draft = await field(agrim).inputValue();
  expect(draft === 'Hi Dev, I am looking for someone who knows product design. Could you help, or do you know someone who can?', draft);
  await field(agrim).fill(mine);
  await agrim.tap(agrim.button('Close'), 'Close');
  expect(await closed(agrim), 'the popup stays');
  await agrim.tap(agrim.button('Ask Dev'), 'Ask Dev again');
  expect((await field(agrim).inputValue()) === mine, await field(agrim).inputValue());
  await agrim.closePopups();
  await agrim.tap(agrim.button('Ask Kai'), 'Ask Kai');
  expect((await field(agrim).inputValue()).startsWith('Hi Kai, I am looking'), await field(agrim).inputValue());
  await agrim.closePopups();
  // A new search has a draft of its own.
  await type(agrim, 'prototyping');
  expect(await agrim.waitSeen('Dev may know someone who can help'), (await agrim.bodyText()).slice(0, 300));
  await agrim.tap(agrim.button('Ask Dev'), 'Ask Dev');
  expect(/knows prototyping/.test(await field(agrim).inputValue()), await field(agrim).inputValue());
  await agrim.closePopups();
  // Dev's page, where the field would be empty.
  await agrim.tap(agrim.button('Cancel'), 'Cancel');
  await agrim.tap(agrim.button(/^Dev\b/), 'Dev');
  await agrim.tap(agrim.button('Ask Dev for help'), 'Ask for help');
  expect((await field(agrim).inputValue()) === mine, await field(agrim).inputValue());
  await R.shot(page, 'words-again');
  await field(agrim).fill('');
  await agrim.closePopups();
  await agrim.goto('/network', { ready: () => bar(agrim).count() });
  await type(agrim, 'product design');
  await agrim.tap(agrim.button('Ask Dev'), 'Ask Dev');
  expect(/^Hi Dev, I am looking/.test(await field(agrim).inputValue()), 'an emptied field does not start afresh');
  await agrim.closePopups();
});

/** Writes down, frame by frame, what the field holds and whether Inbox says that it is empty. */
const film = (p) =>
  p.page.evaluate(() => {
    const frames = (window.__frames = []);
    const seen = (el) => {
      let opacity = 1;
      for (let n = el; n instanceof Element; n = n.parentElement) {
        const css = getComputedStyle(n);
        if (css.display === 'none' || css.visibility === 'hidden') return 0;
        opacity *= Number(css.opacity);
      }
      return opacity;
    };
    const until = performance.now() + 5000;
    const look = () => {
      const popup = document.querySelector('[role=dialog]');
      frames.push({
        words: popup?.querySelector('textarea')?.value ?? null,
        left: popup ? Math.min(...[...popup.querySelectorAll('path[stroke-dashoffset]')].map((el) => Number(el.getAttribute('stroke-dashoffset')))) : null,
        empty: [...document.querySelectorAll('h1, h2, [role=heading]')].some((el) => el.textContent === 'Nothing here yet' && seen(el) > 0.02),
      });
      if (performance.now() < until) requestAnimationFrame(look);
    };
    look();
  });

for (const [how, options, late] of [['at once', {}, 0], ['late', {}, 3000], ['with Reduce Motion', { still: true }, 0]]) {
  await check(`send: the thread reaches Jun, and nothing blinks, when Inbox answers ${how}`, async () => {
    // Lena and Kai have asked nobody yet, and Jun is somebody both of them met.
    const who = how === 'at once' ? 'Dev' : how === 'late' ? 'Kai' : 'Noor';
    const p = await person(who === 'Noor' ? 'Noor' : who, {});
    if (options.still) await p.page.emulateMedia({ reducedMotion: 'reduce' });
    await p.goto(`/person/${as.Jun.userId}`, { ready: () => p.button('Ask Jun for help').count() });
    await p.tap(p.button('Ask Jun for help'), 'Ask for help');
    const words = 'Could you look at my first sketches?';
    await field(p).fill(words);
    await sleep(400);
    if (late)
      await p.page.route(/rpc\/get_inbox\b/, async (route) => {
        if (route.request().method() !== 'OPTIONS') await sleep(late);
        await route.continue().catch(() => {});
      });
    await film(p);
    await p.tap(p.button('Send to Jun'), 'Send');
    expect(await p.waitSeen('Sent to Jun', 5000), 'nothing says that it went');
    await sleep(350);
    await R.shot(p.page, `send-${who.toLowerCase()}`);
    expect(await waitFor(() => p.path() === '/inbox', { timeout: 8000 }), `at ${p.path()}`);
    expect(await p.waitSeen(words, 15000), (await p.bodyText()).slice(0, 200));
    await sleep(600);
    const frames = await p.page.evaluate(() => window.__frames);
    await p.close();
    const held = [...new Set(frames.map((f) => f.words).filter((w) => w !== null))];
    expect(held.length === 1 && held[0] === words, `the field held ${JSON.stringify(held)}`);
    expect(!frames.some((f) => f.empty), `"Nothing here yet" in ${frames.filter((f) => f.empty).length} frames`);
    const lengths = [...new Set(frames.filter((f) => f.left !== null && Number.isFinite(f.left)).map((f) => Math.round(f.left)))];
    expect(lengths.includes(0), `the thread is never whole: ${lengths}`);
    if (options.still) expect(lengths.length <= 2, `it moves: ${lengths}`);
    else expect(lengths.length > 3, `it does not draw itself: ${lengths}`);
    return `${frames.length} frames`;
  });
}

await check('mine: my private line finds its person, marked as mine, and tells two of one name apart', async () => {
  await agrim.goto('/network', { ready: () => bar(agrim).count() });
  await type(agrim, 'bees');
  expect(await agrim.waitSeen('Keeps bees on her roof'), (await agrim.bodyText()).slice(0, 300));
  expect(await agrim.button(/^Sam\. .*Your private line: Keeps bees on her roof/).count(), 'it is not said to be mine');
  await R.shot(page, 'mine-line');
  await type(agrim, 'sam');
  expect(await waitFor(async () => (await agrim.button('Message Sam').count()) === 2), 'not two people called Sam');
  const met = /^Met in \w+( \d{4})?$/;
  expect(await waitFor(() => page.getByText(met).filter({ visible: true }).count()), 'nothing tells them apart');
  await sleep(500);
  await R.shot(page, 'mine-twins');
});

await check('mine: their own sentence is found once this phone has read it', async () => {
  const word = 'lighthouses';
  const find = page.getByRole('textbox').filter({ visible: true }).first();
  await agrim.goto('/network/people', { ready: () => agrim.button(/^Kai\b/).count() });
  await find.fill(word);
  expect(await agrim.waitSeen('Nothing in names, tags or your private lines.'), `"${word}" is found before it was read`);
  await find.fill('');
  await agrim.tap(agrim.button(/^Kai\b/), 'Kai');
  expect(await agrim.waitSeen(SENTENCE), 'Kai\'s page has no sentence');
  await agrim.tap(agrim.button(/^Back/), 'Back');
  await find.fill(word);
  expect(await waitFor(() => agrim.button(/^Kai\b/).count()), `"${word}" is not found`);
  await sleep(400);
  await R.shot(page, 'mine-sentence');
});

await check('held: nobody can be asked right now, and the ask can wait', async () => {
  const later = new Date(Date.now() + 3 * 3600_000).toISOString();
  await fakeStatus(agrim, { mutuals: ['Sam', 'Dev', 'Noor', 'Kai'].map((n) => ({ mutual_id: as[n].userId, open_request_id: null, cooldown_until: later })) });
  await agrim.goto('/network', { ready: () => bar(agrim).count() });
  await sleep(800);
  await type(agrim, 'Who has tamed a zebra?');
  expect(await agrim.waitSeen('No one matches yet'), (await agrim.bodyText()).slice(0, 200));
  await sleep(500);
  await R.shot(page, 'held-search');
  expect((await agrim.button('Ask someone anyway').count()) === 0, '"Ask someone anyway" leads to a list of people who cannot be asked');
  expect(await agrim.button('Keep looking').count(), 'no "Keep looking"');
  const mine = (await call(env, as.Agrim, 'get_inbox')).find((r) => r.role === 'requester') ?? (await call(env, as.Agrim, 'get_past_requests')).find((r) => r.role === 'requester');
  await agrim.goto(`/ask?from=${mine.id}`, { ready: () => agrim.seen('Who else could help?') });
  expect(await waitFor(() => page.getByText(/^Ask again (tomorrow )?at \d+:\d\d [AP]M$/).filter({ visible: true }).count()), 'nobody says when');
  expect(await agrim.button('Keep looking').count(), 'the list ends there');
  await R.shot(page, 'held-list');
  await agrim.tap(agrim.button('Keep looking'), 'Keep looking');
  expect(await waitFor(() => agrim.button('Still looking for').count()), 'it does not lead to what I look for');
  expect(await agrim.waitSeen("You'll hear when someone may be able to help."), 'nothing says what happens next');
  await page.unroute(/rpc\/get_ask_status/);
});

await check('limit: too many searches have calm words, and no "Try again"', async () => {
  await page.route(/rpc\/search_network/, (route) =>
    route.request().method() === 'OPTIONS'
      ? route.continue()
      : route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { code: 'P0001', message: 'rate_limited', details: null, hint: null } }));
  await agrim.goto('/network', { ready: () => bar(agrim).count() });
  // Nobody I know fits; then somebody does, and the line stands under them.
  for (const [words, line] of [['harpsichord', 'That is a lot of searching'], ['design', 'That is a lot of searching. Try again in a while.']]) {
    await type(agrim, words);
    expect(await agrim.waitSeen(line, 20000), `${words}: ${(await agrim.bodyText()).slice(0, 200)}`);
    expect(!(await agrim.seen('Something went wrong')), `${words}: "Something went wrong"`);
    expect((await agrim.button('Try again').count()) === 0, `${words}: "Try again" cannot help`);
    await R.shot(page, `limit-${words}`);
  }
  await page.unroute(/rpc\/search_network/);
});

await check('many: a letter among 150 people draws few rows', async () => {
  const [one] = await call(env, as.Agrim, 'get_network');
  const names = ['Amelia', 'Oliver', 'Zara', 'Theo', 'Leo', 'Maya', 'Ana', 'Omar', 'Ravi', 'Ines'];
  const many = Array.from({ length: 150 }, (_, i) => ({
    ...one,
    id: `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`,
    first_name: names[i % names.length],
    connected_at: new Date(Date.now() - i * 2 * 86_400_000).toISOString(),
    note: null,
  }));
  const p = await person('Agrim', {}, (page) =>
    page.route(/rpc\/get_network\b/, (route) =>
      route.request().method() === 'OPTIONS' ? route.continue() : route.fulfill({ headers: { 'access-control-allow-origin': '*' }, json: many })));
  await p.goto('/network/people', { ready: () => p.button(/^Amelia\b/).count() });
  await sleep(3000);
  const rows = () => p.page.getByRole('button', { name: new RegExp(`^(${names.join('|')})\\b`) }).count();
  const find = p.page.getByRole('textbox').filter({ visible: true }).first();
  const seen = { all: await rows() };
  await p.page.evaluate(() => {
    window.__long = 0;
    new PerformanceObserver((list) => list.getEntries().forEach((e) => (window.__long = Math.max(window.__long, e.duration)))).observe({ type: 'longtask' });
  });
  for (const key of ['a', 'm', 'Backspace', 'Backspace']) {
    await find.press(key);
    await sleep(700);
    seen[`${key}${key in seen ? ' again' : ''}`] = await rows();
  }
  const long = Math.round(await p.page.evaluate(() => window.__long));
  await p.close();
  expect(Object.values(seen).every((n) => n > 0 && n <= 60), JSON.stringify(seen));
  return `${JSON.stringify(seen)}, longest task ${long} ms (development build)`;
});
await agrim.close();

await check('look: both sizes, both schemes, 200% text, a very long name', async () => {
  await rename('Kai', LONG);
  const faults = [];
  for (const [w, h, dark, scale] of [[390, 844, false, 1], [390, 844, true, 1], [320, 568, false, 1], [320, 568, true, 1], [390, 844, false, 2], [320, 568, true, 2]]) {
    const tag = `${w}${dark ? '-dark' : ''}${scale === 2 ? '-200' : ''}`;
    const p = await person('Agrim', { viewport: { width: w, height: h }, dark });
    if (scale !== 1) await p.ctx.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = `${16 * s}px`)), scale);
    const look = async (name) => {
      await sleep(900);
      await R.shot(p.page, `look-${tag}-${name}`);
      const wide = await p.page.evaluate(() => {
        const cut = [...document.querySelectorAll('input, textarea')].filter((el) => {
          if (el.value || !el.placeholder || !el.checkVisibility()) return false;
          const pen = document.createElement('canvas').getContext('2d');
          pen.font = getComputedStyle(el).font;
          return pen.measureText(el.placeholder).width > el.clientWidth;
        });
        return [document.documentElement.scrollWidth > innerWidth ? 'the page is wider than the window' : '', ...cut.map((el) => `"${el.placeholder}" is cut`)].filter(Boolean);
      });
      faults.push(...wide.map((line) => `${tag} ${name}: ${line}`));
    };
    await p.goto('/network', { ready: () => bar(p).count() });
    await settled(p);
    await type(p, 'product design');
    await p.button(`Ask ${LONG}`).first().waitFor({ timeout: 15000 });
    await look('rows');
    await p.tap(p.button(`Ask ${LONG}`), 'Ask');
    await look('ask');
    await p.goto('/network/people', { ready: () => p.button(/^Sam\b/).count() });
    await look('people');
    await p.goto('/ask', { ready: () => p.button(/Sam/).count() });
    await look('someone');
    await p.goto('/asks', { ready: () => p.seen('Still looking for') });
    await look('kept');
    await p.close();
  }
  expect(faults.length === 0, faults.join('; '));
});

await browser.close();
process.exit(R.finish() ? 0 : 1);
