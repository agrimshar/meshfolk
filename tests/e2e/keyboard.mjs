// Keyboard use and short screens on the web (handoff F13 and F3), in real browsers.
//
//   node tests/e2e/keyboard.mjs [--base=http://localhost:8081] [--out=<dir>] [--only=journey|layout|safari]
//                               [--engines=chromium,webkit]
//
// journey: four runs (Chromium 390x844 light, WebKit 390x844 light, Chromium 320x568 dark,
//   WebKit 375x667 dark). Each seeds a fresh world with --connected (Sam met Agrim and Priya)
//   and does the F13 journey with the keyboard only: sign in with Enter; the search bar
//   before the bloom in Tab order, with the 2px ring; Tab from the open, empty bar's last
//   example into the bloom closes the bar as Cancel does (no Cancel, All people back) and the
//   focus stays on that face (brief 10); one Enter on a face opens one page; search; Ask Sam;
//   the popup takes focus, Close comes first, Tab and Shift+Tab stay inside and never stop on an unlabelled
//   element; Escape closes and focus is back on Ask Sam; Enter on the popup sends; after the
//   screen changed, Tab lands on the new screen; the arrow keys choose a segment; Enter on a tab
//   switches tabs; Message Sam opens the chat; Shift+Enter makes a new line, Enter sends and focus
//   stays; an IME's Enter (keyCode 229) does not send; no page errors.
// layout: Chromium, light and dark. Sign in and Email sign-in (signed out), then a new
//   account's three onboarding steps, at 320x568, 375x667 and 390x844: every button and
//   link scrolls fully into the window. Terms opens with Enter and shows the ring. Then a
//   stand-in for the iOS Safari keyboard (window.visualViewport replaced by a fake 260px
//   shorter) at 320x568: on the name and sentence steps the field and Continue are in view.
// safari: iOS 26 Safari's keyboard (brief 13), Chromium light and WebKit dark at 402x714 (the
//   page of an iPhone 17 Pro in Safari, bottom toolbar). The same fake visualViewport, 337px
//   shorter: what the keyboard, the form bar and the address pill cover (measured on iOS 26.5:
//   visualViewport.height 377 of 714). Seeds a fresh world with --connected. With the
//   keyboard up the page is 377 tall (html), and in it: Email and Sign in; the Network bar
//   with the tab bar hidden, its first result, and the results' scroll area ending above
//   the keyboard (measured, not scrolled: a scroll of the list closes the keyboard); the chat's
//   header (Back) and composer, the composer at most 48px above the keyboard, Send sends,
//   the sent message shows and the page stays fitted; the Report popup's note and Send
//   report, then Close once the card is scrolled to its top; Edit sentence's field, Save and
//   Close. A 2px drop (a hardware keyboard's bar) and pinch zoom fit nothing; the keyboard
//   down gives the page its height back and the tab bar.
//
// Prints PASS or FAIL per check, saves screenshots into --out (default: a new folder in the
// OS temp folder), exits 1 if a check failed. Needs: the app at --base (`npm run web`), the
// local Supabase stack, Chromium for tests/e2e, and WebKit where it is (lib/engines.mjs). No
// camera. Accounts stay.
import { execSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright';

import { launch, onPageError, pickEngines } from './lib/engines.mjs';
import { parseArgs, repoRoot } from './lib/env.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const stamp = Date.now().toString(36);
const out = path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-keyboard-${stamp}`)));
const only = args.only ? String(args.only) : null;
const engines = await pickEngines(args);
const PASSWORD = 'meshfolk-dev';
mkdirSync(out, { recursive: true });

let failed = 0;
function check(where, name, ok, detail = '') {
  if (!ok) failed += 1;
  console.log(`${where.padEnd(28)} ${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  return ok;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** What has focus: its label, whether it is inside a popup, whether it is drawn. */
function focused(page) {
  return page.evaluate(() => {
    const a = document.activeElement;
    if (!a || a === document.body) return { label: 'BODY', dialog: false, rendered: false };
    const label = a.id === 'root' ? '#root' : (a.getAttribute('aria-label') || a.getAttribute('placeholder') || a.innerText || '').replace(/\s+/g, ' ').trim();
    return { label, dialog: Boolean(a.closest('[aria-modal="true"]')), rendered: a.getClientRects().length > 0 };
  });
}

/**
 * Brief 10: has the focus left the search bar and its panel, is it on a face of the Network
 * bloom, is the bar open (Cancel), is All people shown.
 */
function bloomState(page) {
  return page.evaluate(() => {
    const a = document.activeElement;
    const outsideBar = Boolean(a && a !== document.body && a.id !== 'root' && !a.closest('[data-testid="network-search-bar"]'));
    const shown = (label) => [...document.querySelectorAll(`[aria-label="${label}"]`)].filter((e) => e.getClientRects().length > 0).length;
    const allPeople = [...document.querySelectorAll('button, [role="button"]')].filter((e) => e.getClientRects().length > 0 && e.innerText.trim() === 'All people').length;
    return {
      outsideBar,
      inBloom: Boolean(a?.closest('[data-testid="network-bloom"]')),
      label: (a?.getAttribute('aria-label') || a?.innerText || '').replace(/\s+/g, ' ').trim(),
      cancel: shown('Cancel'),
      allPeople,
    };
  });
}

/** The focused element's outline, "solid 2px" for the app's ring. */
function ring(page) {
  return page.evaluate(() => {
    const s = getComputedStyle(document.activeElement);
    return `${s.outlineStyle} ${s.outlineWidth}`;
  });
}

/** Tab (or Shift+Tab) until the focused label matches; null after `max` presses. */
async function tabTo(page, match, { max = 40, back = false } = {}) {
  for (let i = 0; i < max; i += 1) {
    await page.keyboard.press(back ? 'Shift+Tab' : 'Tab');
    await sleep(40);
    const f = await focused(page);
    if (match(f.label)) return f;
  }
  return null;
}

/** Focus the app root, as after a popup that changed screens: the next Tab starts at the top. */
function focusRoot(page) {
  return page.evaluate(() => {
    const root = document.getElementById('root');
    root.tabIndex = -1;
    root.focus();
  });
}

async function journey(engineName, width, height, scheme) {
  const where = `${engineName} ${width}x${height} ${scheme}`;
  const world = `kb${stamp.slice(-6)}${engineName[0]}${width}`;
  execSync(`npm --prefix tests/backend run seed -- --world=${world} --connected`, { cwd: repoRoot, stdio: 'pipe' });
  const browser = await launch(engineName);
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme });
  const page = await ctx.newPage();
  const errors = [];
  onPageError(page, (message) => errors.push(message));
  const at = () => new URL(page.url()).pathname;
  const ok = (name, cond, detail) => check(where, name, cond, detail);
  const shot = (name) => page.screenshot({ path: path.join(out, `journey-${engineName}-${width}x${height}-${scheme}-${name}.png`) });
  try {
    // 1. Sign in: the email field has focus; Tab to Password; Enter submits.
    await page.goto(`${base}/email`, { waitUntil: 'networkidle', timeout: 120000 });
    await sleep(1500);
    // On a phone that nobody signed in on yet the form opens on a new account.
    await page.getByRole('button', { name: 'Have an account? Sign in', exact: true }).click();
    await page.getByText('Sign in with email').first().waitFor();
    await page.keyboard.type(`${world}.agrim@meshfolk.test`);
    await page.keyboard.press('Tab');
    await page.keyboard.type(PASSWORD);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => u.pathname === '/network', { timeout: 30000 }).catch(() => {});
    ok('sign in: Enter in Password submits', at() === '/network', at());
    await sleep(2500);

    // 2. Reading order: the search bar, then the bloom. Petals show the 2px ring.
    // With three people or fewer a petal also says what they can help with.
    const isSam = (label) => /^Sam(\.|$)/.test(label ?? '');
    await focusRoot(page);
    const order = [];
    let petalRing = 'not reached';
    // Focus opens the Network bar (brief 04): Cancel follows the bar and the panel's
    // three example asks follow it, so the bloom's first petal is further along the Tab order.
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Tab');
      await sleep(40);
      const label = (await focused(page)).label;
      order.push(label);
      if (isSam(label)) petalRing = await ring(page);
    }
    const iSearch = order.indexOf('Search your network');
    const iSam = order.findIndex(isSam);
    ok(
      'Tab order: the search bar, Cancel, then the bloom (Sam)',
      iSearch >= 0 && order[iSearch + 1] === 'Cancel' && iSam > iSearch + 1,
      order.join(' > '),
    );
    ok('a petal shows the 2px focus ring', petalRing === 'solid 2px', petalRing);

    // 2b. Brief 10: Tab from the open, empty bar (its last example) into the bloom closes the
    // bar as Cancel does, and the focus stays on the face.
    await focusRoot(page);
    const reachedBar = (await tabTo(page, (l) => l === 'Search your network', { max: 10 })) !== null;
    await sleep(300);
    const open = await bloomState(page);
    let entered = null;
    for (let i = 0; i < 8 && !entered; i += 1) {
      await page.keyboard.press('Tab');
      await sleep(40);
      const b = await bloomState(page);
      if (b.outsideBar) entered = b;
    }
    await sleep(600);
    const closed = await bloomState(page);
    const faceRing = await ring(page);
    await shot('bloom-focus');
    ok(
      'Tab into the bloom closes the open, empty bar: no Cancel, All people back',
      reachedBar && open.cancel === 1 && open.allPeople === 0 && entered !== null && closed.cancel === 0 && closed.allPeople === 1,
      JSON.stringify({ open, entered, closed }),
    );
    ok(
      'the focus stays on that face, with the 2px ring',
      entered !== null && entered.inBloom && closed.inBloom && closed.label === entered.label && faceRing === 'solid 2px',
      `${entered?.label} > ${closed.label}, ${faceRing}`,
    );

    // 2c. One Enter on a face opens one page: Back leads straight to the map.
    await focusRoot(page);
    const onSam = (await tabTo(page, isSam)) !== null;
    const pages = await page.evaluate(() => window.history.length);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => u.pathname.startsWith('/person/'), { timeout: 8000 }).catch(() => {});
    await sleep(800);
    const added = (await page.evaluate(() => window.history.length)) - pages;
    ok("one Enter on Sam's face opens his page once", onSam && at().startsWith('/person/') && added === 1, `${at()}, ${added} page(s) added`);
    await page.goBack();
    await page.waitForURL((u) => u.pathname === '/network', { timeout: 8000 }).catch(() => {});
    ok('Back leads to the map', at() === '/network', at());
    await sleep(800);

    // 3. Search, Ask Sam.
    ok('Tab reaches the search bar', (await tabTo(page, (l) => l === 'Search your network')) !== null);
    await page.keyboard.type('fundraising');
    await sleep(2500);
    ok('Tab reaches Ask Sam', (await tabTo(page, (l) => l === 'Ask Sam')) !== null);
    const askRing = await ring(page);
    ok('Ask Sam shows the 2px focus ring', askRing === 'solid 2px', askRing);
    await shot('ring');
    await page.keyboard.press('Enter');
    await sleep(1500);
    let f = await focused(page);
    ok('the Ask popup takes focus', f.dialog, f.label);
    await shot('popup');

    // 4. Tab and Shift+Tab stay in the popup; Close comes first; no unlabelled stop.
    const forward = [];
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Tab');
      await sleep(40);
      forward.push(await focused(page));
    }
    ok('Close is the first Tab stop in the popup', forward[0].label === 'Close', forward[0].label);
    ok('Tab stays in the popup', forward.every((x) => x.dialog && x.label && x.rendered), forward.map((x) => x.label || '(none)').join(' > '));
    const backward = [];
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Shift+Tab');
      await sleep(40);
      backward.push(await focused(page));
    }
    ok(
      'Shift+Tab stays in the popup and never stops on an unlabelled element',
      backward.every((x) => x.dialog && x.label && x.rendered),
      backward.map((x) => x.label || '(none)').join(' < '),
    );

    // 5. Escape closes; focus is back on Ask Sam.
    await page.keyboard.press('Escape');
    await sleep(700);
    f = await focused(page);
    ok('Escape closes the popup, focus back on Ask Sam', (await page.locator('[aria-modal="true"]').count()) === 0 && f.label === 'Ask Sam', f.label);

    // 6. Enter on the popup presses its filled button.
    await page.keyboard.press('Enter');
    await sleep(2000);
    f = await focused(page);
    ok('Enter on Ask Sam opens the popup again, focus on the popup', f.dialog, f.label);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => u.pathname.startsWith('/inbox'), { timeout: 8000 }).catch(() => {});
    ok('Enter on the popup sends to Sam', at().startsWith('/inbox'), at());
    await sleep(1500);

    // 7. The opener is hidden now (Network): Tab still lands on the new screen.
    await page.keyboard.press('Tab');
    await sleep(80);
    f = await focused(page);
    ok('after the screen changed, Tab lands on a control of the new screen', f.label !== 'BODY' && f.rendered && !f.dialog, f.label);

    // 8. The segments are one Tab stop, the chosen one (Requests, after an ask); the arrow keys choose.
    const chosen = (l) => /^Requests/.test(l);
    ok('Tab reaches the chosen segment', chosen((await focused(page)).label) || (await tabTo(page, chosen, { max: 12 })) !== null);
    await page.keyboard.press('ArrowLeft');
    await sleep(500);
    f = await focused(page);
    const isOn = await page.evaluate(() => document.activeElement?.getAttribute('aria-selected') === 'true');
    ok('the left arrow goes to Chats and chooses it', /^Chats/.test(f.label) && isOn, f.label);

    // 9. Enter on a tab switches tabs.
    ok('Tab reaches the Network tab', (await tabTo(page, (l) => /^Network/.test(l))) !== null);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => u.pathname === '/network', { timeout: 8000 }).catch(() => {});
    ok('Enter on the Network tab switches to Network', at() === '/network', at());
    await sleep(1500);

    // 10. Message Sam opens the chat.
    ok('Tab reaches the search bar again', (await tabTo(page, (l) => l === 'Search your network')) !== null);
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('design');
    await sleep(2500);
    ok('Tab reaches Message Sam', (await tabTo(page, (l) => l === 'Message Sam')) !== null);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => u.pathname.startsWith('/chat/'), { timeout: 10000 }).catch(() => {});
    ok('Enter on Message Sam opens the chat', at().startsWith('/chat/'), at());
    await sleep(2000);

    // 11. The composer: Shift+Enter, Enter, focus kept, an IME's Enter.
    ok('Tab reaches the composer', (await tabTo(page, (l) => l === 'Message', { max: 12 })) !== null);
    const box = page.getByLabel('Message', { exact: true });
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.press('Backspace');
    const text = `hello ${engineName} ${width} ${stamp}`;
    await page.keyboard.type(text);
    await page.keyboard.press('Shift+Enter');
    await page.keyboard.type('second line');
    const drafted = await box.inputValue();
    ok('Shift+Enter makes a new line', drafted === `${text}\nsecond line`, JSON.stringify(drafted));
    await page.keyboard.press('Enter');
    await sleep(1500);
    f = await focused(page);
    ok('Enter sends and empties the composer', (await box.inputValue()) === '' && (await page.getByText(text).count()) > 0);
    ok('focus stays in the composer', f.label === 'Message', f.label);
    await page.keyboard.type('ime');
    const imePrevented = await page.evaluate(() => {
      const ta = document.querySelector('textarea[aria-label="Message"]');
      const ev = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', isComposing: false, bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'keyCode', { get: () => 229 });
      Object.defineProperty(ev, 'which', { get: () => 229 });
      ta.dispatchEvent(ev);
      return ev.defaultPrevented;
    });
    await sleep(700);
    const afterIme = await box.inputValue();
    ok('an IME Enter (Safari: keyCode 229) does not send', !imePrevented && afterIme === 'ime', JSON.stringify(afterIme));
    await shot('chat');
  } catch (e) {
    ok('journey ran to the end', false, String(e.message).slice(0, 200));
  }
  ok('no page errors', errors.length === 0, errors.join(' | ').slice(0, 200));
  await browser.close();
}

const SIZES = [
  [320, 568],
  [375, 667],
  [390, 844],
];

/** Runs in the page before the app: window.visualViewport becomes a fake whose height drops by window.__keyboard px (the iOS Safari keyboard, which leaves the page height alone). */
function fakeVisualViewport() {
  const fake = new EventTarget();
  window.__keyboard = 0;
  Object.defineProperties(fake, {
    width: { get: () => window.innerWidth },
    height: { get: () => window.innerHeight - window.__keyboard },
    offsetTop: { get: () => 0 },
    offsetLeft: { get: () => 0 },
    pageTop: { get: () => window.scrollY },
    pageLeft: { get: () => window.scrollX },
    scale: { get: () => window.__scale ?? 1 },
  });
  Object.defineProperty(window, 'visualViewport', { value: fake, configurable: true });
  // A real visualViewport fires resize when the window changes size; react-native-web's
  // Dimensions listens here, so without this the layout would keep the first size.
  window.addEventListener('resize', () => fake.dispatchEvent(new Event('resize')));
  window.__setKeyboard = (px) => {
    window.__keyboard = px;
    fake.dispatchEvent(new Event('resize'));
  };
}

/** Labels of the buttons and links that never come fully into the window, at the top or scrolled to the end. */
async function unreachable(page, width, height) {
  const seen = new Map();
  const look = async () => {
    const list = await page.evaluate(
      (h) =>
        [...document.querySelectorAll('button, [role="button"], [role="link"]')]
          .filter((e) => e.getClientRects().length > 0)
          .map((e) => {
            const r = e.getBoundingClientRect();
            return { label: e.getAttribute('aria-label') || e.innerText.trim().slice(0, 30), inside: r.top >= -0.5 && r.bottom <= h + 0.5 };
          }),
      height,
    );
    for (const x of list) seen.set(x.label, (seen.get(x.label) ?? false) || x.inside);
  };
  await look();
  await page.mouse.move(width / 2, height / 2);
  await page.mouse.wheel(0, 2000);
  await sleep(500);
  await look();
  await page.mouse.wheel(0, -4000);
  await sleep(300);
  return { count: seen.size, missed: [...seen].filter(([, inside]) => !inside).map(([label]) => label) };
}

async function everySize(page, name) {
  for (const scheme of ['light', 'dark']) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [w, h] of SIZES) {
      await page.setViewportSize({ width: w, height: h });
      await sleep(500);
      await page.screenshot({ path: path.join(out, `layout-${name}-${w}x${h}-${scheme}.png`) });
      const { count, missed } = await unreachable(page, w, h);
      check(`layout ${w}x${h} ${scheme}`, `${name}: every button and link scrolls into the window (${count})`, count > 0 && missed.length === 0, missed.join(', '));
    }
  }
  await page.emulateMedia({ colorScheme: 'light' });
  await page.setViewportSize({ width: 390, height: 844 });
  await sleep(300);
}

async function keyboardUp(page, step, fieldLabel) {
  const h = 568;
  const kb = 260;
  await page.setViewportSize({ width: 320, height: h });
  await sleep(400);
  const field = page.getByLabel(fieldLabel, { exact: true });
  await field.focus();
  await page.evaluate((px) => window.__setKeyboard(px), kb);
  await sleep(700);
  const visible = h - kb;
  const fb = await field.boundingBox();
  const cb = await page.getByRole('button', { name: 'Continue', exact: true }).boundingBox();
  const inside = (b) => Boolean(b) && b.y >= -0.5 && b.y + b.height <= visible + 0.5;
  const span = (b) => (b ? `${Math.round(b.y)}-${Math.round(b.y + b.height)}` : 'none');
  check('layout 320x568 keyboard', `${step}: with a 260px keyboard the field and Continue are both in view`, inside(fb) && inside(cb), `field ${span(fb)}, Continue ${span(cb)}, visible 0-${visible}`);
  await page.screenshot({ path: path.join(out, `layout-${step}-keyboard.png`) });
  await page.evaluate(() => window.__setKeyboard(0));
  await field.blur();
  await page.setViewportSize({ width: 390, height: 844 });
  await sleep(400);
}

async function layout() {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  await ctx.addInitScript(fakeVisualViewport);
  const page = await ctx.newPage();
  const errors = [];
  onPageError(page, (message) => errors.push(message));
  const at = () => new URL(page.url()).pathname;
  try {
    await page.goto(`${base}/sign-in`, { waitUntil: 'networkidle', timeout: 120000 });
    await sleep(1500);
    await everySize(page, 'sign-in');
    await focusRoot(page);
    const terms = await tabTo(page, (l) => l === 'Terms', { max: 12 });
    const termsRing = terms ? await ring(page) : 'not reached';
    check('layout', 'sign-in: Tab reaches Terms, with the 2px ring', termsRing === 'solid 2px', termsRing);
    await page.keyboard.press('Enter');
    await page.waitForURL((u) => u.pathname === '/terms', { timeout: 8000 }).catch(() => {});
    check('layout', 'sign-in: Enter on Terms opens the Terms page', at() === '/terms', at());

    await page.goto(`${base}/email`, { waitUntil: 'networkidle' });
    await sleep(1500);
    await everySize(page, 'email');
    await page.getByText('Create your account').first().waitFor();
    await page.getByLabel('Email', { exact: true }).fill(`kb${stamp}.new@meshfolk.test`);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('checkbox', { name: "I'm 18 or older" }).click();
    await page.getByRole('button', { name: 'Create account', exact: true }).click();
    await page.waitForURL((u) => u.pathname === '/name', { timeout: 30000 });
    await sleep(1500);

    await everySize(page, 'name');
    await keyboardUp(page, 'name', 'First name');
    await page.getByLabel('First name', { exact: true }).fill('Kim');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.waitForURL((u) => u.pathname === '/sentence', { timeout: 15000 });
    await sleep(1000);

    await everySize(page, 'sentence');
    await keyboardUp(page, 'sentence', 'What can people come to you for');
    await page.getByLabel('What can people come to you for', { exact: true }).fill('I fix bikes and teach people to ride them.');
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    await page.waitForURL((u) => u.pathname === '/tags', { timeout: 15000 });
    await sleep(1500);
    await everySize(page, 'tags');
  } catch (e) {
    check('layout', 'layout ran to the end', false, String(e.message).slice(0, 200));
  }
  check('layout', 'no page errors', errors.length === 0, errors.join(' | ').slice(0, 200));
  await browser.close();
}

const SAFARI = { width: 402, height: 714, keyboard: 337 };

/** Is the box fully inside the part of the page above the keyboard? */
const inBand = (b, visible) => Boolean(b) && b.y >= -0.5 && b.y + b.height <= visible + 0.5;
const span = (b) => (b ? `${Math.round(b.y)}-${Math.round(b.y + b.height)}` : 'none');

async function safari(engineName, scheme) {
  const { width, height, keyboard } = SAFARI;
  const visible = height - keyboard;
  const where = `safari ${engineName} ${scheme}`;
  const world = `kbs${stamp.slice(-6)}${engineName[0]}`;
  execSync(`npm --prefix tests/backend run seed -- --world=${world} --connected`, { cwd: repoRoot, stdio: 'pipe' });
  const browser = await launch(engineName);
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme });
  await ctx.addInitScript(fakeVisualViewport);
  const page = await ctx.newPage();
  const errors = [];
  onPageError(page, (message) => errors.push(message));
  const at = () => new URL(page.url()).pathname;
  const ok = (name, cond, detail) => check(where, name, cond, detail);
  const shot = (name) => page.screenshot({ path: path.join(out, `safari-${engineName}-${scheme}-${name}.png`) });
  const setKeyboard = async (px, scale = 1) => {
    await page.evaluate(([k, s]) => {
      window.__scale = s;
      window.__setKeyboard(k);
    }, [px, scale]);
    await sleep(700);
  };
  const pageHeight = () => page.evaluate(() => document.documentElement.style.height);
  const box = (locator) => locator.first().boundingBox();
  const tabsShown = () => page.evaluate(() => [...document.querySelectorAll('[role="tab"]')].filter((e) => e.getClientRects().length > 0).length);
  /** The bottom edge of the nearest scrolling ancestor of the element (aria-label); null when none scrolls. */
  const scrollerBottom = (label) =>
    page.evaluate((l) => {
      let s = document.querySelector(`[aria-label="${l}"]`);
      while (s && !(s.scrollHeight > s.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
      return s ? s.getBoundingClientRect().bottom : null;
    }, label);
  /** Scroll the nearest scrolling ancestor of the element (aria-label) to its top or end; its bottom edge. */
  const scrollAround = (label, to) =>
    page.evaluate(
      ([l, end]) => {
        let s = document.querySelector(`[aria-label="${l}"]`);
        while (s && !(s.scrollHeight > s.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement;
        if (!s) return null;
        s.scrollTop = end ? s.scrollHeight : 0;
        return s.getBoundingClientRect().bottom;
      },
      [label, to === 'end'],
    );
  try {
    // 1. Email sign-in: the field and Sign in above the keyboard. A hardware keyboard and
    // pinch zoom fit nothing.
    await page.goto(`${base}/email`, { waitUntil: 'networkidle', timeout: 120000 });
    await sleep(1500);
    // On a phone that nobody signed in on yet the form opens on a new account.
    await page.getByRole('button', { name: 'Have an account? Sign in', exact: true }).click();
    await page.getByText('Sign in with email').first().waitFor();
    const email = page.getByLabel('Email', { exact: true });
    await email.focus();
    await setKeyboard(keyboard);
    let h = await pageHeight();
    let fb = await box(email);
    let bb = await box(page.getByRole('button', { name: 'Sign in', exact: true }));
    ok('email: the page is as tall as what shows above the keyboard', h === `${visible}px`, h);
    ok('email: the field and Sign in are above the keyboard', inBand(fb, visible) && inBand(bb, visible), `field ${span(fb)}, Sign in ${span(bb)}, visible 0-${visible}`);
    await shot('email');
    await setKeyboard(2);
    ok('email: a hardware keyboard (2px) fits nothing', (await pageHeight()) === '', await pageHeight());
    await setKeyboard(keyboard, 2);
    ok('email: pinch zoom fits nothing', (await pageHeight()) === '', await pageHeight());
    await setKeyboard(0);
    await email.blur();
    await email.fill(`${world}.agrim@meshfolk.test`);
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.waitForURL((u) => u.pathname === '/network', { timeout: 30000 }).catch(() => {});
    ok('sign in', at() === '/network', at());
    // Sam is new on the map: a toast says so, and a list ends above it while it shows.
    // (What a screen reader hears of it stays, one pixel wide.)
    const news = () => [...document.querySelectorAll('div, span')].some((e) => !e.children.length && /^Sam, met /.test(e.textContent) && e.getBoundingClientRect().width > 20);
    await page.waitForFunction(news, null, { timeout: 10000 }).catch(() => {});
    await page.waitForFunction((shown) => !new Function(`return (${shown})()`)(), String(news), { timeout: 15000 });
    await sleep(500);

    // 2. The Network bar: the tab bar hides; the results' scroll area ends at the keyboard.
    const bar = page.getByLabel('Search your network', { exact: true });
    await bar.focus();
    await setKeyboard(keyboard);
    ok('network: the tab bar hides while the keyboard is up', (await tabsShown()) === 0, `${await tabsShown()} tabs`);
    await bar.fill('design');
    await sleep(2500);
    // Measured, not scrolled: react-native-web's on-drag (SearchResults) blurs the bar on any
    // scroll of the list, as a finger drag closes the keyboard in Safari.
    const resultsEnd = await scrollerBottom('Message Sam');
    const mb = await box(page.getByRole('button', { name: 'Message Sam', exact: true }));
    ok(
      "network: the bar, the first result and the end of the results' scroll area are above the keyboard",
      inBand(await box(bar), visible) && inBand(mb, visible) && resultsEnd !== null && resultsEnd <= visible + 0.5,
      `bar ${span(await box(bar))}, Message Sam ${span(mb)}, results end ${resultsEnd === null ? 'not scrolling' : Math.round(resultsEnd)}`,
    );
    // The tab bar is hidden, so the results do not fade out at their end.
    const listMask = () =>
      page.evaluate((l) => {
        let s = document.querySelector(`[aria-label="${l}"]`);
        while (s && !/(auto|scroll)/.test(getComputedStyle(s).overflowY)) s = s.parentElement;
        if (!s) return null;
        const cs = getComputedStyle(s);
        return cs.maskImage && cs.maskImage !== 'none' ? cs.maskImage : cs.webkitMaskImage || '';
      }, 'Message Sam');
    const maskUp = await listMask();
    ok('network: with the keyboard up the results have no fade at their end', maskUp !== null && maskUp.includes('12px') && !maskUp.includes('100% -'), `mask ${maskUp}`);
    await shot('network');
    await setKeyboard(0);
    ok('network: the keyboard down gives the page its height and the tab bar back', (await pageHeight()) === '' && (await tabsShown()) > 0, `${await pageHeight()}, ${await tabsShown()} tabs`);
    const maskDown = await listMask();
    // From the last percentage on: nothing shows from the top of the tab bar down.
    const foot = Number(/100% - (\d+)px\)\)$/.exec(maskDown ?? '')?.[1] ?? 0);
    const barTop = await page.evaluate(() => window.innerHeight - document.querySelector('[role="tablist"][aria-label="Tabs"]').getBoundingClientRect().top);
    ok('network: with the keyboard down the results end at the tab bar again', foot > 0 && Math.abs(foot - barTop) <= 8, `mask ${maskDown}, the bar's top at ${Math.round(barTop)}px from the foot`);

    // 3. The chat: the header and the composer stay in view; Send sends and the page stays fitted.
    await page.getByRole('button', { name: 'Message Sam', exact: true }).first().click();
    await page.waitForURL((u) => u.pathname.startsWith('/chat/'), { timeout: 10000 }).catch(() => {});
    ok('Message Sam opens the chat', at().startsWith('/chat/'), at());
    await sleep(2000);
    const composer = page.getByLabel('Message', { exact: true });
    await composer.focus();
    await setKeyboard(keyboard);
    const back = await box(page.getByRole('button', { name: 'Back', exact: true }));
    let cb = await box(composer);
    ok(
      'chat: the header and the composer are above the keyboard, the composer just above it',
      inBand(back, visible) && inBand(cb, visible) && visible - (cb.y + cb.height) <= 48,
      `Back ${span(back)}, composer ${span(cb)}, visible 0-${visible}`,
    );
    const text = `safari ${engineName} ${stamp}`;
    await composer.fill(text);
    await page.getByRole('button', { name: 'Send', exact: true }).first().click();
    await sleep(1500);
    const sent = await box(page.getByText(text, { exact: true }));
    h = await pageHeight();
    ok(
      'chat: Send with the keyboard up sends, the message shows above the keyboard, the page stays fitted',
      (await composer.inputValue()) === '' && inBand(sent, visible) && h === `${visible}px`,
      `message ${span(sent)}, page ${h}`,
    );
    await shot('chat');

    // 4. The Report popup (chat menu): its note and Send report above the keyboard; Close
    // once the card is scrolled to its top.
    await composer.blur();
    await setKeyboard(0);
    await page.getByRole('button', { name: 'More', exact: true }).first().click();
    await sleep(800);
    await page.getByRole('button', { name: /^Report Sam/ }).first().click();
    await sleep(1200);
    const note = page.getByLabel('Anything else we should know (optional)', { exact: true });
    await note.focus();
    await setKeyboard(keyboard);
    fb = await box(note);
    bb = await box(page.getByRole('button', { name: 'Send report', exact: true }));
    ok('report: the note and Send report are above the keyboard', inBand(fb, visible) && inBand(bb, visible), `note ${span(fb)}, Send report ${span(bb)}`);
    await shot('report');
    await scrollAround('Close', 'top');
    await sleep(300);
    const close = await box(page.getByRole('button', { name: 'Close', exact: true }));
    ok('report: Close comes into view when the card is scrolled to its top', inBand(close, visible), `Close ${span(close)}`);
    await page.keyboard.press('Escape');
    await setKeyboard(0);
    await sleep(700);

    // 5. Edit sentence: the field, Save and Close above the keyboard.
    await page.goto(`${base}/profile`, { waitUntil: 'networkidle' });
    await sleep(2000);
    // Agrim's sentence in the seed (tests/backend/seed-dev.ts) is the button that opens it.
    await page.getByRole('button', { name: 'Help with data pipelines, and honest feedback on hackathon projects.', exact: true }).first().click();
    await sleep(1200);
    const sentence = page.getByLabel('What can people come to you for', { exact: true });
    await sentence.focus();
    await setKeyboard(keyboard);
    fb = await box(sentence);
    bb = await box(page.getByRole('button', { name: 'Save', exact: true }));
    const cl = await box(page.getByRole('button', { name: 'Close', exact: true }));
    ok('edit sentence: the field, Save and Close are above the keyboard', inBand(fb, visible) && inBand(bb, visible) && inBand(cl, visible), `field ${span(fb)}, Save ${span(bb)}, Close ${span(cl)}`);
    await shot('edit-sentence');
    await sentence.blur();
    await setKeyboard(0);
    ok('edit sentence: the keyboard down gives the page its height back', (await pageHeight()) === '', await pageHeight());
  } catch (e) {
    ok('safari ran to the end', false, String(e.message).slice(0, 200));
  }
  ok('no page errors', errors.length === 0, errors.join(' | ').slice(0, 200));
  await browser.close();
}

if (!only || only === 'journey') {
  await journey('chromium', 390, 844, 'light');
  if (engines.includes('webkit')) await journey('webkit', 390, 844, 'light');
  await journey('chromium', 320, 568, 'dark');
  if (engines.includes('webkit')) await journey('webkit', 375, 667, 'dark');
}
if (!only || only === 'layout') await layout();
if (!only || only === 'safari') {
  await safari('chromium', 'light');
  if (engines.includes('webkit')) await safari('webkit', 'dark');
}
console.log(failed ? `${failed} check(s) failed` : 'all checks passed');
console.log(`screenshots: ${out}`);
process.exit(failed ? 1 : 0);
