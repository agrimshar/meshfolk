// The exported web build, served as the hosting serves it (lib/hosting.mjs), in Chromium.
//
//   node tests/e2e/web-build.mjs [--dir=<export>] [--out=<dir>] [--world=<name>] [--only=answers,public,...]
//
// Without --dir it exports first, into a new folder in the OS temp folder, for this address
// (http://localhost:4199: the QR codes hold it). Needs the local Supabase stack and Chromium for
// tests/e2e. Seeds its own world (--demo). Exits 1 if a check failed.
//
// answers  Plain requests, before any script runs: every address that a link, a reload or a QR code
//          opens answers 200 with its own title; an unknown one 404. The headers are on every page.
//          The files for installed-app links and the manifest have their types.
// public   Signed out: every page that needs no account, at 390x844 and 320x568, light and dark, on
//          a wide window and with 200% text. Nothing sticks out sideways, every control is 48px
//          tall, one h1, one filled button at most. The way from "Delete your account" through Sign
//          in to Settings. Terms and help from Sign in. The not-found page and its way out. The
//          long pages by keyboard alone. Every page without JavaScript, and what stands there while
//          the app loads. Going on from an open page after the connection is lost.
// links    A code link signed out keeps the person on the way in; a chat link signed out leads to
//          Sign in and then to the chat.
// app      Agrim, Sam and Priya signed in: every main screen by its address, the tab title of each,
//          a message that arrives live (websocket), a scan with a fake camera whose decoder does
//          not arrive the first time, and screens opened for the first time offline.
// frame    Another site cannot show the app in a frame.
// policy   At the end: not one Content-Security-Policy violation, blocked request, page error, file
//          of ours that is not there, or request to a third party in everything above.
import { execFileSync, execSync } from 'node:child_process';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright';

import { fakeCameraArgs, writeY4m } from './lib/camera.mjs';
import { parseArgs, readEnv, repoRoot } from './lib/env.mjs';
import { startHosting } from './lib/hosting.mjs';
import { sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const PORT = 4199;
const args = parseArgs();
const stamp = Date.now().toString(36);
const out = path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-web-build-${stamp}`)));
const only = args.only ? String(args.only).split(',') : null;
const runs = (part) => !only || only.includes(part);
const env = readEnv();
const R = createReport(out);

let dir = args.dir ? path.resolve(String(args.dir)) : null;
if (!dir) {
  dir = path.join(tmpdir(), `meshfolk-web-build-${stamp}-export`);
  R.note(`exporting to ${dir}`);
  execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', dir], {
    cwd: repoRoot,
    env: { ...process.env, MESHFOLK_WEB_BUILD: '1', EXPO_PUBLIC_WEB_URL: `http://localhost:${PORT}` },
    stdio: 'pipe',
  });
}
execFileSync('node', [path.join(repoRoot, 'scripts/check-web-export.mjs'), `--dir=${dir}`], { stdio: 'inherit' });

const hosting = await startHosting({ dir, port: PORT });
const base = hosting.base;
const camera = path.join(out, 'camera.y4m');
writeY4m(camera, null);
// channel: the headless shell has no camera.
const browser = await chromium.launch({ channel: 'chromium', args: fakeCameraArgs(camera) });

const ID = '00000000-0000-4000-8000-000000000000';
/** Everything the browser blocked or complained about, with the page it happened on. */
const violations = [];

async function open({ width = 390, height = 844, dark = false, scale = 1, storageState, permissions = [], script = true } = {}) {
  const ctx = await browser.newContext({
    viewport: { width, height },
    colorScheme: dark ? 'dark' : 'light',
    javaScriptEnabled: script,
    storageState,
    permissions,
  });
  await ctx.exposeFunction('meshfolkViolation', (v) => violations.push(v));
  await ctx.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      window.meshfolkViolation(`${location.pathname}: ${e.violatedDirective} blocked ${e.blockedURI} ${e.sourceFile ?? ''}:${e.lineNumber}`);
    });
  });
  if (scale !== 1) {
    await ctx.addInitScript((s) => document.addEventListener('DOMContentLoaded', () => (document.documentElement.style.fontSize = `${16 * s}px`)), scale);
  }
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  page.on('request', (r) => {
    const { protocol, origin } = new URL(r.url());
    if (/^(http|ws)s?:$/.test(protocol) && ![base, new URL(env.supabaseUrl).origin].includes(origin)) violations.push(`a request to ${origin}`);
  });
  page.on('response', (r) => {
    if (r.status() >= 400 && r.url().startsWith(base) && !r.request().isNavigationRequest()) violations.push(`${r.status()} for ${r.url().slice(base.length)}`);
  });
  page.on('pageerror', (e) => violations.push(`${new URL(page.url()).pathname}: page error ${e.message.slice(0, 300)}`));
  page.on('console', (m) => {
    const text = m.text();
    if (/Content Security Policy|Permissions[- ]Policy|Refused to|unrecognized feature/i.test(text)) violations.push(`${new URL(page.url()).pathname}: ${text.slice(0, 300)}`);
  });
  return page;
}

const visit = async (page, address, ready) => {
  const res = await page.goto(base + address, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => document.querySelector('#root')?.childElementCount > 0);
  if (ready) await page.getByText(ready, { exact: true }).filter({ visible: true }).first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  await sleep(600);
  return res;
};
const button = (page, name) => page.getByRole('button', { name, exact: true }).filter({ visible: true }).first();
const at = (page) => new URL(page.url()).pathname;
/** Something that needs scrolling sideways sticks out of the window. */
const sticksOut = (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

const PUBLIC = [
  ['/sign-in', 'Sign in | meshfolk', null],
  ['/terms', 'Terms | meshfolk', 'Terms'],
  ['/privacy', 'Privacy Policy | meshfolk', 'Privacy Policy'],
  ['/help', 'Help and contact | meshfolk', 'Help and contact'],
  ['/help/rules', 'Community rules | meshfolk', 'Community rules'],
  ['/help/child-safety', 'Child safety | meshfolk', 'Child safety'],
  ['/help/delete-account', 'Delete your account | meshfolk', 'Delete your account'],
];

if (runs('answers')) {
  const linked = [
    ['/', 'meshfolk'],
    ['/c/some-token_123', 'Connect | meshfolk'],
    [`/chat/${ID}`, 'Chat | meshfolk'],
    [`/person/${ID}`, 'Connection | meshfolk'],
    [`/intro/${ID}`, 'Introduction | meshfolk'],
    ['/network', 'Network | meshfolk'],
    ['/meet', 'Meet | meshfolk'],
    ['/meet/scan', 'Scan | meshfolk'],
    ['/inbox', 'Inbox | meshfolk'],
    ['/inbox?segment=requests', 'Inbox | meshfolk'],
    ['/profile', 'Your profile | meshfolk'],
    ...PUBLIC.map(([address, title]) => [address, title]),
  ];
  for (const [address, title] of linked) {
    await R.check(`answers: ${address} is 200 with its own page`, async () => {
      const res = await fetch(base + address);
      const html = await res.text();
      expect(res.status === 200, `status ${res.status}`);
      const found = /<title[^>]*>([^<]*)<\/title>/.exec(html)?.[1];
      expect(found === title, `title "${found}"`);
      for (const [name, value] of [['referrer-policy', 'no-referrer'], ['x-content-type-options', 'nosniff']]) {
        expect(res.headers.get(name) === value, `${name}: ${res.headers.get(name)}`);
      }
      const policy = res.headers.get('content-security-policy') ?? '';
      expect(/default-src 'none'/.test(policy) && /frame-ancestors 'none'/.test(policy), `policy: ${policy}`);
      expect(!/'unsafe-eval'/.test(policy), 'the policy allows eval');
      expect(res.headers.get('permissions-policy')?.includes('camera=(self)'), 'no permissions policy');
    });
  }
  await R.check('answers: an unknown address is 404 with the not-found page', async () => {
    const res = await fetch(`${base}/no/such/page`);
    expect(res.status === 404, `status ${res.status}`);
    expect((await res.text()).includes('Page not found | meshfolk'), 'not the not-found page');
    expect(res.headers.get('content-security-policy'), 'no policy on it');
  });
  await R.check('answers: files for installed-app links and the home screen', async () => {
    for (const [file, type] of [
      ['/.well-known/apple-app-site-association', 'application/json'],
      ['/.well-known/assetlinks.json', 'application/json'],
      ['/manifest.webmanifest', 'application/manifest+json'],
      ['/icons/icon-512.png', 'image/png'],
      ['/icons/link-card.png', 'image/png'],
    ]) {
      const res = await fetch(base + file, { redirect: 'manual' });
      expect(res.status === 200 && res.headers.get('content-type') === type, `${file}: ${res.status} ${res.headers.get('content-type')}`);
    }
  });
}

if (runs('public')) {
  const looks = [
    ['390', { width: 390, height: 844 }],
    ['390-dark', { width: 390, height: 844, dark: true }],
    ['320', { width: 320, height: 568 }],
    ['320-dark', { width: 320, height: 568, dark: true }],
    ['320-200', { width: 320, height: 568, scale: 2 }],
    ['1280', { width: 1280, height: 800 }],
  ];
  for (const [look, options] of looks) {
    await R.check(`public: every page at ${look}`, async () => {
      const page = await open(options);
      for (const [address, title, ready] of PUBLIC) {
        await visit(page, address, ready);
        const name = `${look}${address.replace(/\W+/g, '-')}`;
        await R.shot(page, name);
        expect((await page.title()) === title, `${address}: tab title "${await page.title()}"`);
        expect((await sticksOut(page)) <= 0, `${address} sticks out by ${await sticksOut(page)}`);
        // Sign in belongs to another part of the app: its own tests look at it.
        if (address === '/sign-in') continue;
        const facts = await page.evaluate(() => {
          const shown = (e) => e.getClientRects().length > 0;
          const controls = [...document.querySelectorAll('[role=button],button,a[href],[role=link]')].filter(shown);
          return {
            h1: [...document.querySelectorAll('h1,[role=heading]:not([aria-level])')].filter(shown).length,
            small: controls.filter((e) => e.getBoundingClientRect().height < 47.5).map((e) => e.getAttribute('aria-label') ?? e.textContent),
            nameless: controls.filter((e) => !(e.getAttribute('aria-label') ?? e.textContent ?? '').trim()).length,
          };
        });
        expect(facts.h1 === 1, `${address}: ${facts.h1} first headings`);
        expect(facts.small.length === 0, `${address}: under 48px: ${facts.small.join(', ')}`);
        expect(facts.nameless === 0, `${address}: ${facts.nameless} controls without a name`);
        // The foot of the page: its last control.
        await page.getByRole('button').filter({ visible: true }).last().scrollIntoViewIfNeeded();
        await sleep(300);
        if (!/terms|privacy/.test(address) || look === '390') await R.shot(page, `${name}-foot`);
      }
      await page.context().close();
    });
  }

  await R.check('public: help leads to each page and Back leads back', async () => {
    const page = await open();
    await visit(page, '/help', 'Help and contact');
    for (const [, , title] of PUBLIC.slice(1).filter(([address]) => address !== '/help')) {
      await button(page, title).click();
      await page.getByRole('heading', { name: title, exact: true }).filter({ visible: true }).first().waitFor();
      expect(await waitFor(async () => (await page.title()).startsWith(title)), `tab title "${await page.title()}"`);
      await button(page, 'Back').click();
      expect(await waitFor(() => at(page) === '/help'), `at ${at(page)}`);
    }
    await button(page, 'Back').click();
    expect(await waitFor(() => at(page) === '/sign-in'), `opened by address, Back leads to ${at(page)}`);
    await page.context().close();
  });

  await R.check('public: a long page by keyboard alone', async () => {
    const page = await open();
    await visit(page, '/privacy', 'Privacy Policy');
    const text = page.getByRole('group', { name: 'Privacy Policy' });
    const scrolled = () => text.evaluate((e) => e.scrollTop);
    const focused = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent);
    expect((await focused()) === 'Privacy Policy', `it starts at "${await focused()}"`);
    await page.keyboard.press('PageDown');
    expect(await waitFor(async () => (await scrolled()) > 300), `Page Down leaves it at ${await scrolled()}`);

    await button(page, 'Back').focus();
    await page.keyboard.press('Tab');
    expect((await focused()) === 'On this page', `after Back comes "${await focused()}"`);
    await page.keyboard.press('Enter');
    const list = page.getByRole('dialog', { name: 'On this page' });
    await list.waitFor();
    await sleep(400);
    await R.shot(page, 'contents');
    const names = await list.getByRole('listitem').allTextContents();
    expect(names.length > 15, `${names.length} sections`);
    const wanted = 'How long things are kept';
    for (let i = 0; i <= names.length && (await focused()) !== wanted; i++) await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await list.waitFor({ state: 'hidden' });
    expect(await waitFor(async () => (await focused()) === wanted), `it lands on "${await focused()}"`);
    const y = (await page.getByRole('heading', { name: wanted }).boundingBox()).y;
    expect(y > 104 && y < 200, `the section begins at ${y}`);
    await R.shot(page, 'contents-picked');

    await button(page, 'On this page').press('Enter');
    await list.waitFor();
    await page.keyboard.press('Escape');
    await list.waitFor({ state: 'hidden' });
    expect(await waitFor(async () => (await focused()) === 'On this page'), `Escape leads to "${await focused()}"`);
    await visit(page, '/help', 'Help and contact');
    expect((await page.getByRole('button', { name: 'On this page' }).count()) === 0, 'a short page has a list of its sections');
    await page.context().close();
  });

  await R.check('public: without JavaScript a page has its whole text, and the app says what it needs', async () => {
    for (const dark of [false, true]) {
      const page = await open({ script: false, dark });
      for (const [address, , title] of PUBLIC.slice(1)) {
        await page.goto(base + address);
        await page.getByRole('heading', { level: 1, name: title, exact: true }).waitFor();
        expect((await page.locator('.mf-plain p, .mf-plain li').count()) > 8, `${address} is short`);
        expect((await page.getByText('Loading', { exact: true }).filter({ visible: true }).count()) === 0, `${address} says Loading`);
      }
      await R.shot(page, `no-script${dark ? '-dark' : ''}`);
      await page.goto(`${base}/c/some-token`);
      // Playwright's text search skips a <noscript>, so the words are read from the element.
      const words = await page.locator('.mf-plain p').innerText();
      expect(words.startsWith('meshfolk needs JavaScript. Turn it on'), `it says "${words}"`);
      await page.locator('.mf-plain a[href="/help"]').click();
      await page.getByRole('heading', { level: 1, name: 'Help and contact' }).waitFor();
      await page.context().close();
    }
  });

  await R.check('public: a slow start shows that something is coming, a quick one does not', async () => {
    for (const dark of [false, true]) {
      const page = await open({ dark });
      let arrive;
      const held = new Promise((resolve) => (arrive = resolve));
      await page.route(/\/entry-[^/]*\.js$/, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto(`${base}/help`, { waitUntil: 'commit' });
      const sign = page.getByRole('status').filter({ hasText: 'Loading' });
      const seen = () => sign.evaluate((e) => Number(getComputedStyle(e).opacity));
      await sign.waitFor({ state: 'attached' });
      expect((await seen()) < 0.1, 'it shows at once');
      expect(await waitFor(async () => (await seen()) === 1, { timeout: 5000 }), 'it never shows');
      await R.shot(page, `loading${dark ? '-dark' : ''}`);
      arrive();
      await page.getByRole('heading', { name: 'Help and contact' }).waitFor();
      expect((await sign.count()) === 0, 'it stays');
      await page.context().close();
    }
  });

  await R.check('public: every page opens from another one after the connection is lost', async () => {
    const page = await open();
    await visit(page, '/help', 'Help and contact');
    await page.context().setOffline(true);
    for (const [, , title] of PUBLIC.slice(1).filter(([address]) => address !== '/help')) {
      await button(page, title).click();
      await page.getByRole('heading', { name: title, exact: true }).filter({ visible: true }).first().waitFor();
      await button(page, 'Back').click();
      expect(await waitFor(() => at(page) === '/help'), `at ${at(page)}`);
    }
    await page.context().close();
  });

  await R.check('public: an unknown address says so and leads on', async () => {
    const page = await open();
    const res = await visit(page, '/no/such/page', 'Nothing here');
    expect(res.status() === 404, `status ${res.status()}`);
    await R.shot(page, 'not-found');
    await button(page, 'Help and contact').click();
    expect(await waitFor(() => at(page) === '/help'), `at ${at(page)}`);
    await button(page, 'Back').click();
    await button(page, 'Go to meshfolk').click();
    expect(await waitFor(() => at(page) === '/sign-in'), `at ${at(page)}`);
    await page.context().close();
  });
}

// ─── With accounts ───────────────────────────────────────────────────────────────────────
const world = String(args.world ?? `web${stamp.slice(-6)}`);
const needsAccounts = ['links', 'app', 'frame'].some(runs);
if (needsAccounts && !args.world) {
  execSync(`npm --prefix tests/backend run seed -- --world=${world} --demo=accepted`, { cwd: repoRoot, stdio: 'pipe' });
  R.note(`world ${world}`);
}

/** A session from the server, put where the app keeps it: the sign-in form has its own tests. */
async function sessionOf(name) {
  const res = await fetch(`${env.supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: env.anonKey, 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${world}.${name}@meshfolk.test`, password: 'meshfolk-dev' }),
  });
  const session = await res.json();
  if (!session.access_token) throw new Error(`no session for ${name}: ${JSON.stringify(session).slice(0, 200)}`);
  const key = `sb-${new URL(env.supabaseUrl).hostname.split('.')[0]}-auth-token`;
  return {
    session,
    storageState: { cookies: [], origins: [{ origin: base, localStorage: [{ name: key, value: JSON.stringify(session) }] }] },
    rpc: async (fn, body = {}) => {
      const answer = await fetch(`${env.supabaseUrl}/rest/v1/rpc/${fn}`, {
        method: 'POST',
        headers: { apikey: env.anonKey, authorization: `Bearer ${session.access_token}`, 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const text = await answer.text();
      if (!answer.ok) throw new Error(`${fn}: ${text.slice(0, 200)}`);
      return text ? JSON.parse(text) : null;
    },
  };
}

if (runs('links')) {
  await R.check('links: a chat link opened signed out leads to Sign in, and after it to the chat', async () => {
    const agrim = await sessionOf('agrim');
    const chat = (await agrim.rpc('get_chats'))[0];
    const page = await open();
    const res = await visit(page, `/chat/${chat.id}`);
    expect(res.status() === 200, `status ${res.status()}`);
    expect(await waitFor(() => at(page) === '/sign-in'), `at ${at(page)}`);
    await button(page, 'Continue with email').click();
    await page.getByLabel('Email', { exact: true }).filter({ visible: true }).first().fill(`${world}.agrim@meshfolk.test`);
    await page.getByLabel('Password', { exact: true }).filter({ visible: true }).first().fill('meshfolk-dev');
    await page.keyboard.press('Enter');
    expect(await waitFor(() => at(page) === `/chat/${chat.id}`, { timeout: 30000 }), `at ${at(page)}`);
    await R.shot(page, 'link-chat');
    await page.context().close();
  });

  await R.check('links: "Delete your account" goes through Sign in to Settings', async () => {
    const page = await open();
    await visit(page, '/help/delete-account', 'Delete your account');
    await button(page, 'Sign in to delete it').click();
    expect(await waitFor(() => at(page) === '/sign-in'), `at ${at(page)}`);
    await button(page, 'Continue with email').click();
    await page.getByLabel('Email', { exact: true }).filter({ visible: true }).first().fill(`${world}.sam@meshfolk.test`);
    await page.getByLabel('Password', { exact: true }).filter({ visible: true }).first().fill('meshfolk-dev');
    await page.keyboard.press('Enter');
    expect(await waitFor(() => at(page) === '/settings', { timeout: 30000 }), `at ${at(page)}`);
    await page.getByText('Delete account', { exact: true }).filter({ visible: true }).first().scrollIntoViewIfNeeded();
    await R.shot(page, 'delete-in-settings');
    await page.context().close();
  });

  await R.check('links: a code link opened signed out starts the app, not the not-found page', async () => {
    const sam = await sessionOf('sam');
    const { token } = await sam.rpc('create_qr_token');
    const page = await open();
    const res = await visit(page, `/c/${token}`);
    expect(res.status() === 200, `status ${res.status()}`);
    await sleep(1500);
    await R.shot(page, 'link-code');
    expect((await page.getByText('Nothing here', { exact: true }).count()) === 0, 'the not-found page');
    expect((await page.evaluate(() => document.referrer)) === '', 'a referrer');
    await page.context().close();
  });
}

if (runs('app')) {
  const [agrim, sam, priya] = await Promise.all(['agrim', 'sam', 'priya'].map(sessionOf));
  const network = await agrim.rpc('get_network');
  const chats = await agrim.rpc('get_chats');
  const contact = network.find((c) => c.kind === 'met') ?? network[0];
  const introduced = network.find((c) => c.kind === 'introduced');
  const direct = chats.find((c) => c.kind === 'direct') ?? chats[0];
  const screens = [
    ['/network', 'Network'],
    ['/network/people', 'All people'],
    ['/meet', 'Meet'],
    ['/inbox', 'Inbox'],
    ['/inbox?segment=chats', 'Inbox'],
    ['/inbox/past-requests', 'Past requests'],
    [`/person/${contact.id}`, 'Connection'],
    ...(introduced ? [[`/intro/${introduced.id}`, 'Introduction']] : []),
    [`/chat/${direct.id}`, 'Chat'],
    ['/profile', 'Your profile'],
    ['/profile/blocked', 'Blocked people'],
    ['/ask', 'Ask someone'],
    ['/settings', 'Settings'],
    ['/settings/ai', 'AI helper'],
  ];
  const page = await open({ storageState: agrim.storageState });
  for (const [address, title] of screens) {
    await R.check(`app: ${address.replace(/[0-9a-f-]{36}/, '<id>')} by its address`, async () => {
      const res = await visit(page, address);
      expect(res.status() === 200, `status ${res.status()}`);
      await sleep(1200);
      await R.shot(page, `app${address.replace(/[0-9a-f-]{36}/, 'id').replace(/\W+/g, '-')}`);
      expect(at(page) === address.split('?')[0], `at ${at(page)}`);
      expect(await waitFor(async () => (await page.title()) === `${title} | meshfolk`, { timeout: 3000 }), `tab title "${await page.title()}"`);
    });
  }

  // What /help, the Privacy Policy and the review notes tell people to do, word for word.
  await R.check('app: the way to Settings that the help pages describe', async () => {
    await visit(page, '/network');
    await button(page, 'Your profile').click();
    await page.getByRole('button', { name: /^Settings/ }).filter({ visible: true }).first().click();
    expect(await waitFor(() => at(page) === '/settings'), `at ${at(page)}`);
    for (const label of ['Download my data', 'Delete account', 'Help and contact']) {
      await page.getByText(label, { exact: true }).filter({ visible: true }).first().waitFor();
    }
    await visit(page, `/person/${contact.id}`);
    await page.getByRole('button', { name: /menu|more/i }).filter({ visible: true }).first().click();
    await sleep(700);
    await R.shot(page, 'person-menu');
    for (const label of [/^Report/, /^Block/]) {
      expect((await page.getByText(label).filter({ visible: true }).count()) > 0, `no ${label} in the menu of a person`);
    }
  });

  await R.check('app: a message arrives live', async () => {
    const other = await open({ storageState: (direct.members ?? []).some((m) => m.first_name === 'Priya') ? priya.storageState : sam.storageState });
    await visit(page, `/chat/${direct.id}`);
    await visit(other, `/chat/${direct.id}`);
    await sleep(1500);
    const words = `Hello from the web build ${stamp}`;
    const field = other.getByRole('textbox').filter({ visible: true }).last();
    await field.fill(words);
    await button(other, 'Send').click();
    await page.getByText(words, { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 10000 });
    await other.context().close();
  });

  await R.check('app: the camera reads a code, also when the decoder did not arrive the first time', async () => {
    const scanner = await open({ storageState: agrim.storageState, permissions: ['camera'] });
    const owner = await open({ storageState: priya.storageState });
    await visit(owner, '/meet');
    const code = owner.getByRole('img', { name: 'Your meshfolk code' }).filter({ visible: true }).first();
    await code.waitFor();
    await sleep(1500);
    writeY4m(camera, await code.screenshot());
    // The decoder is the one script a page does not load by itself (webBarcodeDetector.ts).
    let asked = 0;
    await scanner.route(/\/_expo\/static\/js\/web\/(?!entry-|__expo)[^/]+\.js$/, (route) => (++asked === 1 ? route.abort() : route.continue()));
    // Nor is its WebAssembly file, and that one is large.
    let files = 0;
    await scanner.route('**/scan/zxing_reader.wasm', (route) => (++files === 1 ? route.abort() : route.continue()));
    await visit(scanner, '/meet/scan');
    await scanner.getByText("You're connected with Priya", { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 25000 });
    await sleep(800);
    await R.shot(scanner, 'scan');
    expect(asked > 1 && files > 1, `the decoder was asked for ${asked} times, its file ${files} times`);
    writeY4m(camera, null);
    await scanner.context().close();
    await owner.context().close();
  });

  await R.check('app: Meet has the decoder before the first scan, so Scan reads a code although the line went', async () => {
    const scanner = await open({ storageState: agrim.storageState, permissions: ['camera'] });
    const file = scanner.waitForResponse((r) => r.url().endsWith('/scan/zxing_reader.wasm'), { timeout: 15000 });
    await visit(scanner, '/meet');
    expect((await file).ok(), 'no file');
    await scanner.context().close();
  });

  await R.check('app: a screen opened for the first time offline is there, and so is the way back', async () => {
    const away = await open({ storageState: sam.storageState });
    await visit(away, '/network');
    await sleep(1500);
    await away.context().setOffline(true);
    await button(away, 'Your profile').click();
    await away.getByRole('button', { name: /^Settings/ }).filter({ visible: true }).first().click();
    expect(await waitFor(() => at(away) === '/settings'), `at ${at(away)}`);
    await away.getByText('Privacy Policy', { exact: true }).filter({ visible: true }).first().click();
    await away.getByRole('heading', { name: 'Privacy Policy' }).filter({ visible: true }).first().waitFor();
    await R.shot(away, 'offline-privacy');
    await button(away, 'Back').click();
    expect(await waitFor(() => at(away) === '/settings'), `at ${at(away)}`);
    await R.shot(away, 'offline-settings');
    expect((await away.getByText('Something went wrong on our side').count()) === 0, 'the error screen');
    await away.context().close();
  });
  await page.context().close();
}

if (runs('frame')) {
  await R.check('frame: another site cannot show the app in a frame', async () => {
    const other = createServer((_, res) => res.writeHead(200, { 'content-type': 'text/html' }).end(`<iframe src="${base}/c/x" width="390" height="800"></iframe>`));
    await new Promise((resolve) => other.listen(0, '127.0.0.1', resolve));
    const page = await browser.newPage();
    const refused = [];
    page.on('console', (m) => refused.push(m.text()));
    await page.goto(`http://localhost:${other.address().port}/`);
    await sleep(2500);
    const text = await page.frames()[1].evaluate(() => document.body?.innerText ?? '').catch(() => '');
    expect(!/meshfolk/i.test(text), `the frame shows "${text.slice(0, 80)}"`);
    expect(refused.some((line) => /frame-ancestors/.test(line)), `nothing refused it: ${refused.join(' | ')}`);
    await page.close();
    await new Promise((resolve) => other.close(resolve));
  });
}

await R.check('policy: nothing was blocked, nothing was missing, no page failed, no third party was asked', async () => {
  expect(violations.length === 0, [...new Set(violations)].slice(0, 8).join(' || '));
});

await browser.close();
await hosting.stop();
process.exit(R.finish({ base, dir, world }) ? 0 : 1);
