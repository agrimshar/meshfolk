// How much the web app downloads and how often it calls the server, measured on an exported build.
//
//   npm run export:web
//   npm --prefix tests/backend run seed -- --world=light --demo
//   node tests/e2e/light.mjs [--dist=dist] [--base=<url>] [--world=light] [--idle=130] [--out=<dir>]
//
// As Agrim of the seeded world, at 390 by 844:
//   pages    the JavaScript each page loads, raw and gzipped: signed out Sign in and Terms, signed in
//            Network, Meet, Inbox and Scan. The web app is one bundle (README, "Hosting the web
//            build"), so each page brings the same: at most BUDGET gzipped, no icon that the app does
//            not use, and the code reader of Scan only from Meet on, where a browser needs it.
//   calls    a first start (nothing on the device), two quiet minutes, a reload, two quiet minutes:
//            each list is read once at the first start and once more in the first minute, then only
//            the check for changes runs; a reload after that minute reads no list again (skipped with
//            --idle under 60). A tab that nobody looks at asks nothing, and asks at once when it is
//            looked at again.
//   change   Sam changes his first name, which sends no event: Agrim's screen shows it within a
//            minute, and only the lists that hold a name are read.
//   search   "Who knows fundraising?" typed at three speeds, with AI allowed: how many searches and AI
//            calls went out; on a slow line all but the last search are dropped on their way; one
//            letter searches nothing, two after a pause or at once with Return; a search typed offline says so and goes on when the
//            phone is back; without a yes to AI nothing on Network speaks of it and nothing calls it;
//            nothing typed is on the device after.
//
// --base measures a server that already runs (an older build). Prints PASS or FAIL per check and
// every number, writes numbers.json and screenshots into --out, exits 1 if a check failed.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

import { call, session } from './lib/asks.mjs';
import { defaultOutDir, parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { startHosting } from './lib/hosting.mjs';
import { sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');

const args = parseArgs();
const env = readEnv();
const world = args.world ?? 'light';
const idle = Number(args.idle ?? 130);
const report = createReport(args.out ?? defaultOutDir('light'));
const hosting = args.base ? null : await startHosting({ dir: args.dist ?? path.join(repoRoot, 'dist') });
const base = args.base ?? hosting.base;
const numbers = { pages: {}, calls: {}, search: {} };

const email = (who) => `${world}.${who}@meshfolk.test`;
const PASSWORD = 'meshfolk-dev';
const LISTS = ['get_network', 'get_chats', 'get_inbox', 'get_my_profile'];
/** The most a first visit may download, gzipped. Near it, look for a package that came in whole. */
const BUDGET = 1200 * 1024;
const kb = (bytes) => `${Math.round(bytes / 1024)} KB`;

/** The stored session of an account, as supabase-js keeps it. */
async function storedSession(who) {
  const res = await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: env.anonKey, 'content-type': 'application/json' },
    body: JSON.stringify({ email: email(who), password: PASSWORD }),
  });
  if (!res.ok) throw new Error(`sign in ${email(who)}: ${res.status} (seed the world first)`);
  return [`sb-${new URL(env.supabaseUrl).hostname.split('.')[0]}-auth-token`, await res.text()];
}

/** A page that notes each call to the server and each script it loads. */
async function open(browser, stored) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  if (stored) await ctx.addInitScript(([key, value]) => localStorage.getItem(key) ?? localStorage.setItem(key, value), stored);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  let calls = [];
  const scripts = new Map();
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.origin !== new URL(env.supabaseUrl).origin || request.method() === 'OPTIONS') return;
    const action = url.pathname.startsWith('/functions/') ? `:${JSON.parse(request.postData() ?? '{}').action}` : '';
    calls.push({ name: url.pathname.split('/').at(-1) + action, body: request.postData() ?? '', dropped: false, request });
  });
  page.on('requestfailed', (request) => {
    for (const made of calls) if (made.request === request) made.dropped = true;
  });
  page.on('response', async (response) => {
    if (!/\/_expo\/static\/js\/.*\.js$/.test(new URL(response.url()).pathname)) return;
    scripts.set(response.url(), await response.body().catch(() => Buffer.alloc(0)));
  });
  return {
    ctx,
    page,
    scripts,
    /** The calls since the last take(). */
    take: () => {
      const taken = calls;
      calls = [];
      return taken;
    },
  };
}

function count(calls) {
  const by = {};
  for (const { name } of calls) by[name] = (by[name] ?? 0) + 1;
  return by;
}
const say = (by) => Object.entries(by).map(([name, n]) => `${name} ${n}`).join(', ') || 'nothing';

/** Only the reader itself holds this. Our loader names its functions, so a function's name proves nothing. */
const READER = 'ZXING_CPP_COMMIT';

async function weigh(name, tab) {
  await tab.page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await sleep(1000);
  const files = [...tab.scripts.values()];
  const raw = files.reduce((n, f) => n + f.length, 0);
  const gzip = files.reduce((n, f) => n + gzipSync(f).length, 0);
  numbers.pages[name] = { files: files.length, raw, gzip };
  report.note(`${name}: ${files.length} scripts, ${kb(raw)}, gzipped ${kb(gzip)}`);
  return files.map((f) => f.toString('utf8')).join('\n');
}

const browser = await chromium.launch();
try {
  for (const page of ['/sign-in', '/terms']) {
    const tab = await open(browser);
    await tab.page.goto(base + page);
    await weigh(page, tab);
    await tab.ctx.close();
  }

  const stored = await storedSession('agrim');
  const [agrim, sam] = [await session(env, email('agrim'), PASSWORD), await session(env, email('sam'), PASSWORD)];
  await call(env, agrim, 'set_ai_enabled', { p_on: true });

  let meet = '';
  for (const page of ['/meet', '/inbox', '/meet/scan']) {
    const tab = await open(browser, stored);
    await tab.page.goto(base + page);
    const loaded = await weigh(page, tab);
    if (page === '/meet') meet = loaded;
    await tab.ctx.close();
  }

  const tab = await open(browser, stored);
  const { page } = tab;
  const face = (name) => page.locator('[data-testid="network-bloom"]').getByRole('button', { name: new RegExp(name) }).first();
  await page.goto(`${base}/network`);
  await face('Sam').waitFor();
  const readsCodes = await page.evaluate(() => /native code/.test(String(globalThis.BarcodeDetector ?? '')));
  const code = await weigh('/network', tab);
  await report.shot(page, 'network');
  await report.check(`a page downloads at most ${kb(BUDGET)}, only the icons in use and no code reader`, () => {
    const icons = new Set([...code.matchAll(/name:"([a-z0-9-]+)",size:24/g)].map((m) => m[1])).size;
    const { gzip } = numbers.pages['/network'];
    numbers.pages.icons = icons;
    expect(gzip <= BUDGET, `${kb(gzip)} gzipped`);
    expect(icons > 0 && icons < 100, `${icons} icons`);
    expect(!code.includes(READER), 'the code reader is there');
    // Meet does bring it to this browser, so the line above can see it.
    expect(readsCodes || meet.includes(READER), 'the code reader is not where it was looked for');
    return `${kb(gzip)} gzipped, ${icons} icons`;
  });

  /** Counts the calls of the next `seconds`, under a name. */
  async function during(name, seconds) {
    await sleep(seconds * 1000);
    const by = count(tab.take());
    numbers.calls[name] = by;
    report.note(`${name}: ${say(by)}`);
    return by;
  }
  const lists = (by) => LISTS.filter((l) => by[l]);

  const first = await during('first start (12 s)', 10);
  await report.check('a first start reads each list once', () => {
    for (const list of LISTS) expect(first[list] === 1, `${list} ${first[list] ?? 0}`);
  });
  const minutes = await during(`the next ${idle} s`, idle);
  await report.check('then each list at most once more, and the check for changes', () => {
    for (const list of LISTS) expect((minutes[list] ?? 0) <= 1, `${list} ${minutes[list]}`);
  });

  await page.reload();
  await face('Sam').waitFor();
  const again = await during('a reload (10 s)', 10);
  if (idle < 60) report.record('a reload reads no list again', 'skip', `holds after the first minute, and --idle is ${idle}`);
  else await report.check('a reload reads no list again', () => expect(lists(again).length === 0, lists(again).join(', ')));

  // The same account in a tab behind another one, meanwhile.
  const behind = await open(browser, stored);
  await behind.page.goto(`${base}/network`);
  await behind.page.locator('[data-testid="network-bloom"]').waitFor();
  await sleep(3000);
  const look = (state) =>
    behind.page.evaluate((visibility) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => visibility });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  await look('hidden');
  behind.take();
  tab.take();
  const quiet = await during(`${idle} quiet seconds`, idle);
  await report.check('a quiet minute is one small question', () => {
    expect(Object.keys(quiet).every((name) => name === 'get_versions'), say(quiet));
  });

  await report.check('a tab that nobody looks at asks nothing, and asks at once when it comes back', async () => {
    const hidden = count(behind.take());
    await look('visible');
    await sleep(2000);
    const back = count(behind.take());
    await behind.ctx.close();
    expect(Object.keys(hidden).length === 0, `hidden: ${say(hidden)}`);
    expect(back.get_versions === 1, `back: ${say(back)}`);
    return `back: ${say(back)}`;
  });

  await report.check("Sam's new name, which sends no event, shows within a minute, and only lists with a name are read", async () => {
    const rename = (name) => call(env, sam, 'update_profile', { p_first_name: name });
    const since = Date.now();
    await rename('Samir');
    try {
      expect(await waitFor(() => face('Samir').isVisible(), { timeout: 75_000 }), 'still Sam after 75 s');
      const seconds = Math.round((Date.now() - since) / 1000);
      await report.shot(page, 'renamed');
      const by = await during('Sam renamed', 2);
      expect(!by.get_my_profile && by.get_network === 1, say(by));
      return `after ${seconds} s: ${say(by)}`;
    } finally {
      await rename('Sam');
    }
  });

  const bar = page.getByLabel('Search your network');
  async function type(text, ms) {
    await bar.click();
    tab.take();
    await bar.pressSequentially(text, { delay: ms });
    await sleep(3000);
    const calls = tab.take().filter(({ name }) => name === 'search_network' || name.startsWith('ai:'));
    const dropped = calls.filter((c) => c.dropped).length;
    return { ...count(calls), dropped };
  }
  await report.check('one letter searches nothing, two search once after a pause', async () => {
    const one = await type('f', 90);
    expect(!one.search_network && !one['ai:tags_from_ask'], `one letter: ${say(one)}`);
    const by = (numbers.search['fu'] = await type('u', 90));
    await page.getByRole('heading', { name: 'No one matches yet' }).waitFor();
    await report.shot(page, 'two-letters');
    await page.getByText('Cancel', { exact: true }).click();
    expect(by.search_network === 1, `two letters: ${say(by)}`);
  });
  for (const [speed, ms] of [['quick', 90], ['slow', 300], ['halting', 450]]) {
    await report.check(`"Who knows fundraising?" typed ${speed}, ${ms} ms a letter, finds who can help`, async () => {
      const by = (numbers.search[speed] = await type('Who knows fundraising?', ms));
      const found = await page.getByRole('heading', { name: 'Through your connections' }).isVisible();
      await report.shot(page, `search-${speed}`);
      await page.getByText('Cancel', { exact: true }).click();
      expect(found, 'no results');
      return say(by);
    });
  }
  await report.check('on a slow line a search is dropped as soon as the text moves on', async () => {
    await page.route('**/rpc/search_network', async (route) => {
      await sleep(1500);
      await route.continue().catch(() => {}); // already dropped
    });
    const by = (numbers.search['slow line, 450 ms a letter'] = await type('fundraising', 450));
    await page.unroute('**/rpc/search_network');
    await report.shot(page, 'search-slow-line');
    await page.getByText('Cancel', { exact: true }).click();
    expect(by.dropped >= by.search_network - 1, say(by));
    return say(by);
  });
  await report.check('a search typed offline says so, and goes on by itself when the phone is back', async () => {
    await tab.ctx.setOffline(true);
    await type('Fundraising, who could help?', 90); // not asked before: an answer that is still here would show
    await report.shot(page, 'search-offline');
    const told = await page.getByText("You're offline").isVisible();
    await tab.ctx.setOffline(false);
    expect(told, 'not a word about it');
    await page.getByRole('heading', { name: 'Through your connections' }).waitFor({ timeout: 5000 });
    await page.getByText('Cancel', { exact: true }).click();
  });
  await report.check('without a yes to AI the search says nothing of it and calls none', async () => {
    await call(env, agrim, 'set_ai_enabled', { p_on: false });
    try {
      const without = await open(browser, stored);
      await without.page.goto(`${base}/network`);
      await without.page.locator('[data-testid="network-bloom"]').waitFor();
      const field = without.page.getByLabel('Search your network');
      await field.click();
      await sleep(500);
      await report.shot(without.page, 'panel-without-ai');
      const words = await without.page.locator('body').innerText();
      await field.pressSequentially('Who knows fundraising?', { delay: 60 });
      await without.page.getByRole('heading', { name: 'Through your connections' }).waitFor();
      await sleep(1500);
      const by = count(without.take());
      await without.ctx.close();
      expect(!/\bAI\b/.test(words) && words.includes('First the people you know, then who of them may know someone.'), words.replace(/\s+/g, ' '));
      expect(!by['ai:tags_from_ask'], say(by));
    } finally {
      await call(env, agrim, 'set_ai_enabled', { p_on: true });
    }
  });
  await report.check('nothing that was typed is on the device', async () => {
    await sleep(2000);
    const saved = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    expect(!saved.includes('Who knows'), 'a search is in the saved cache');
    return `cache ${kb(saved.length)}`;
  });
} finally {
  await browser.close();
  await hosting?.stop();
  writeFileSync(path.join(report.out, 'numbers.json'), JSON.stringify(numbers, null, 2));
}
process.exitCode = report.finish(numbers) ? 0 : 1;
