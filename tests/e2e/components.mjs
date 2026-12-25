// The shared components in a browser, from the gallery: what every screen gets from them for free.
//
//   node tests/e2e/components.mjs [--base=http://localhost:8081] [--out=<dir>] [--only=keys|text|popup|move|targets|offline]
//
// keys: a button that loads keeps the focus and ignores presses; Enter in a field keeps the focus;
//   one Tab stop and the arrow keys in every radio group and switch; the ring round the search bar
//   and the composer after Tab, none after a click; what has the focus is clear of the tab bar; a line
//   for a screen reader goes into the page once; in forced colours the chosen option differs and the
//   icons can be seen.
// text: at 200% on 320 and 390 the links of Sign in stay in the window, nothing is wider than its
//   popup, a label too long for its half stacks the switch, and a step shows its whole title. A name
//   of forty letters breaks inside its row.
// popup: a tall menu says that more follows until its end is reached; the page behind stays dark
//   while one popup takes the place of another, with Reduce Motion too; the focus lands inside.
// move: the beads of a timeline stay on their lines as days come and go; a row that joins a list
//   stays in the page's flow; a toast stands clear of the foot of the screen, and goes although the
//   pointer rests on it.
// targets: every control of the gallery takes a press 23px from its middle on every side; a thread
//   between two people I introduced may lose one side to a face, and is under nothing else.
// offline: no "Try again" while the phone is offline, and one try by itself when it is back.
//
// Prints PASS or FAIL per check, saves screenshots into --out, exits 1 if a check failed. Needs the
// app at --base (`npm run web`) and Chromium. No account, no stack.
import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { chromium } from 'playwright';

import { parseArgs, repoRoot } from './lib/env.mjs';

const { PNG } = createRequire(path.join(repoRoot, 'package.json'))('pngjs');
const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const out = path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-components-${Date.now().toString(36)}`)));
mkdirSync(out, { recursive: true });

let failed = 0;
function check(name, ok, detail = '') {
  if (!ok) failed += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const browser = await chromium.launch();

/** One section of the gallery. `scale`: text size, `open`: which popup is open. */
async function gallery(section, { w = 390, h = 844, scale = 1, dark = false, reduce = false, forced = false, open } = {}) {
  const context = await browser.newContext({
    viewport: { width: w, height: h },
    colorScheme: dark ? 'dark' : 'light',
    reducedMotion: reduce ? 'reduce' : 'no-preference',
    forcedColors: forced ? 'active' : 'none',
  });
  if (scale !== 1) {
    await context.addInitScript((s) => {
      const put = () => document.documentElement && (document.documentElement.style.fontSize = `${16 * s}px`);
      put();
      document.addEventListener('DOMContentLoaded', put);
    }, scale);
  }
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on('pageerror', (e) => check(`no error on ${section}`, false, e.message.slice(0, 200)));
  await page.goto(`${base}/dev/gallery?scheme=${dark ? 'dark' : 'light'}&only=${section}${open ? `&open=${open}` : ''}`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await page.getByTestId(`section-${section}`).waitFor({ timeout: 120000 });
  await sleep(900);
  page.shot = (name) => page.screenshot({ path: path.join(out, `${name}.png`) });
  page.done = () => context.close();
  return page;
}

/** The name of what has the focus. */
const focused = (page) =>
  page.evaluate(() => {
    const e = document.activeElement;
    return !e || e === document.body ? 'nothing' : (e.getAttribute('aria-label') ?? e.textContent ?? '').trim() || e.tagName;
  });
const ringed = (page, selector) =>
  page.evaluate((s) => {
    for (let e = document.querySelector(s); e && e !== document.body; e = e.parentElement) {
      const { outlineStyle, outlineWidth } = getComputedStyle(e);
      if (outlineStyle === 'solid' && parseFloat(outlineWidth) >= 2) return true;
    }
    return false;
  }, selector);

async function keys() {
  let p = await gallery('Button');
  const busy = p.getByRole('button', { name: 'Send', exact: true });
  await busy.focus();
  await p.keyboard.press('Enter');
  check('a button that loads keeps the focus', (await focused(p)) === 'Send', await focused(p));
  check('and is busy, not gone', (await busy.getAttribute('aria-disabled')) === 'true' && (await busy.getAttribute('aria-busy')) === 'true' && (await busy.getAttribute('disabled')) === null);
  await p.done();

  p = await gallery('Field');
  await p.getByLabel('First name', { exact: true }).focus();
  await p.keyboard.press('Enter');
  check('Enter in a field keeps the focus there', (await focused(p)) === 'First name', await focused(p));
  const mic = p.getByRole('button', { name: 'Dictate' }).nth(1);
  check('the mic keeps the focus while it tidies', await mic.evaluate((e) => (e.focus(), document.activeElement === e)));
  await p.done();

  for (const [section, group, first, second] of [
    ['OptionRow', 'What is wrong?', 'Spam or a scam', 'Something else'],
    ['SegmentedControl', 'Appearance', 'System', 'Light'],
    ['SegmentedControl', 'Inbox', 'Requests', 'Chats'],
  ]) {
    p = await gallery(section);
    const items = p.getByLabel(group, { exact: true }).locator('[role=radio], [role=tab]');
    const stops = await items.evaluateAll((all) => all.filter((e) => e.tabIndex === 0).length);
    await items.first().focus();
    await p.keyboard.press('ArrowRight');
    const on = await items.nth(1).evaluate((e) => (e.getAttribute('aria-checked') ?? e.getAttribute('aria-selected')) === 'true');
    const at = await focused(p);
    await p.keyboard.press('ArrowUp');
    check(`"${group}": one Tab stop, the arrows pick`, stops === 1 && on && at.startsWith(second) && (await focused(p)).startsWith(first), `${stops} stops, ${at}`);
    await p.done();
  }

  for (const [section, field] of [['SearchBar', 'input[aria-label="Find someone by name"]'], ['Composer', 'textarea']]) {
    p = await gallery(section);
    await p.locator(field).first().click();
    const clicked = await ringed(p, field);
    await p.keyboard.press('Shift+Tab');
    await p.keyboard.press('Tab');
    check(`${section}: a ring after Tab, none after a click`, !clicked && (await ringed(p, field)), await focused(p));
    await p.shot(`ring-${section}`);
    await p.done();
  }

  p = await gallery('TabScrollView', { h: 640 });
  await p.getByRole('button', { name: 'Sam' }).focus();
  let hidden = 0;
  for (let i = 0; i < 9; i += 1) {
    await p.keyboard.press('Tab');
    await sleep(60);
    // The bar's top is 92px over the foot of the list, and what is under it is faded away.
    const over = await p.evaluate(() => {
      const e = document.activeElement;
      let list = e.parentElement;
      while (list && getComputedStyle(list).overflowY !== 'auto') list = list.parentElement;
      return list.getBoundingClientRect().bottom - 92 - e.getBoundingClientRect().bottom;
    });
    if (over < 0) hidden += 1;
  }
  check('no row with the focus is under the tab bar', hidden === 0, `${hidden} of 9`);
  await p.done();

  p = await gallery('StatusText');
  const spoken = await p.evaluate(async () => {
    const heard = [];
    new MutationObserver((all) => all.forEach((m) => m.addedNodes.forEach((n) => n.textContent?.includes('offline') && heard.push(n.textContent)))).observe(document.body, { childList: true, subtree: true, characterData: true });
    const next = [...document.querySelectorAll('button')].find((b) => b.textContent === 'Next line');
    next.click();
    await new Promise((r) => setTimeout(r, 400));
    next.click();
    await new Promise((r) => setTimeout(r, 600));
    return heard.length;
  });
  check('an error line goes into the page once', spoken === 1, `${spoken} times`);
  await p.done();

  p = await gallery('SegmentedControl', { forced: true });
  const edges = await p.getByLabel('Appearance').getByRole('radio').evaluateAll((all) => all.map((e) => parseFloat(getComputedStyle(e).borderTopWidth)));
  check('forced colours: the chosen option has a thicker edge', edges[0] > edges[1] && edges[1] > 0, edges.join(', '));
  await p.shot('forced-colours');
  await p.done();

  // Send is a light arrow on a fill that high contrast takes away: it was an empty circle.
  p = await gallery('Composer', { forced: true });
  const send = await p.getByRole('button', { name: 'Send' }).first().evaluate((e) => {
    const line = e.querySelector('svg path, svg line, svg polygon');
    const page = document.createElement('i');
    page.style.color = 'ButtonText';
    document.body.append(page);
    return { icon: getComputedStyle(line).stroke, words: getComputedStyle(page).color };
  });
  check("forced colours: an icon has the colour of the system's words", send.icon === send.words, JSON.stringify(send));
  await p.shot('forced-colours-send');
  await p.done();
}

async function text() {
  for (const w of [320, 390]) {
    let p = await gallery('LegalLine', { w, scale: 2 });
    const links = await p.getByRole('link').evaluateAll((all) => all.map((e) => e.getBoundingClientRect()).map((r) => [Math.round(r.left), Math.round(r.right)]));
    check(`${w} at 200%: Terms, rules and Privacy Policy are in the window`, links.length === 3 && links.every(([left, right]) => left >= 0 && right <= w), JSON.stringify(links));
    await p.shot(`legal-${w}`);
    await p.done();

    for (const open of ['1', 'form', 'tall', 'menu']) {
      p = await gallery('Popup', { w, h: 568, scale: 2, open });
      await sleep(400);
      const cut = await p.evaluate(() => {
        const card = document.querySelector('[role=dialog]');
        const box = card.getBoundingClientRect();
        const outside = [...card.querySelectorAll('*')].filter((e) => {
          const r = e.getBoundingClientRect();
          return e.children.length === 0 && e.textContent && (r.left < box.left - 1 || r.right > box.right + 1);
        });
        const inWindow = box.left >= 0 && box.right <= window.innerWidth && box.top >= 0 && box.bottom <= window.innerHeight;
        return [inWindow ? '' : 'card outside the window', ...outside.map((e) => e.textContent)].filter(Boolean);
      });
      check(`${w} at 200%: popup "${open}" keeps its words inside`, cut.length === 0, cut.join('; '));
      await p.shot(`popup-${open}-${w}`);
      await p.done();
    }

    p = await gallery('Button', { w, scale: 2 });
    const wide = await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.scrollWidth > b.clientWidth + 1 || b.getBoundingClientRect().right > window.innerWidth).map((b) => b.textContent));
    check(`${w} at 200%: every button holds its label`, wide.length === 0, wide.join('; '));
    const marks = await p.evaluate(() => [...document.querySelectorAll('button svg')].filter((e) => !e.parentElement.closest('svg')).map((e) => Math.round(e.getBoundingClientRect().width)));
    check(`${w} at 200%: icons and marks keep their size`, marks.length > 0 && Math.min(...marks) >= 18, `${Math.min(...marks)}px`);
    await p.shot(`buttons-${w}`);
    await p.done();

    p = await gallery('StepCard', { w, scale: 2 });
    const short = await p.evaluate(() => [...document.querySelectorAll('[role=group] div')].filter((e) => e.children.length === 0 && e.textContent && e.scrollHeight > e.clientHeight + 2).map((e) => e.textContent));
    check(`${w} at 200%: a step shows its title`, short.length === 0, short.join('; '));
    await p.shot(`step-${w}`);
    await p.done();
  }

  for (const section of ['MenuItem', 'CheckRow']) {
    const p = await gallery(section, { w: 320 });
    const row = await p.getByRole(section === 'MenuItem' ? 'button' : 'checkbox', { name: /Wolfe/ }).evaluate((e) => {
      const words = [...e.querySelectorAll('*')].find((n) => n.children.length === 0 && n.textContent.includes('Wolfe'));
      const range = document.createRange();
      range.selectNodeContents(words);
      return { words: Math.round(range.getBoundingClientRect().right), row: Math.round(e.getBoundingClientRect().right) };
    });
    check(`320: a name of forty letters breaks inside its ${section}`, row.words <= row.row && row.row <= 320, JSON.stringify(row));
    await p.shot(`long-name-${section}`);
    await p.done();
  }

  const p = await gallery('SegmentedControl', { scale: 2 });
  const lines = await p.getByLabel('Order').getByRole('radio').evaluateAll((all) => all.map((e) => Math.round(e.getBoundingClientRect().top)));
  check('390 at 200%: a label too long for its half stands on a line of its own', lines[0] !== lines[1], lines.join(', '));
  await p.shot('segments');
  await p.done();
}

/** Mean brightness of every frame that the browser draws while `act` runs. */
async function brightness(page, act, ms) {
  const cdp = await page.context().newCDPSession(page);
  const frames = [];
  cdp.on('Page.screencastFrame', ({ data, sessionId }) => {
    const { data: pixels } = PNG.sync.read(Buffer.from(data, 'base64'));
    let sum = 0;
    let n = 0;
    for (let i = 0; i < pixels.length; i += 4 * 97) {
      sum += (pixels[i] + 2 * pixels[i + 1] + pixels[i + 2]) / 4;
      n += 1;
    }
    frames.push(sum / n);
    cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  await sleep(200);
  await act();
  await sleep(ms);
  await cdp.send('Page.stopScreencast');
  await cdp.detach();
  return frames;
}

async function popup() {
  let p = await gallery('Popup', { h: 480, scale: 1.5, open: 'menu' });
  const more = () => p.evaluate(() => [...document.querySelectorAll('[role=dialog] [aria-hidden=true]')].some((e) => e.querySelector('svg') && !e.closest('button') && Math.abs(e.getBoundingClientRect().bottom - e.closest('[role=dialog]').getBoundingClientRect().bottom) < 3));
  const before = await more();
  await p.shot('menu-more');
  await p.evaluate(() => (document.querySelector('[role=dialog] [role=group]').scrollTop = 9999));
  await sleep(300);
  check('a tall menu says that more follows, until its end', before && !(await more()));
  await p.shot('menu-end');
  await p.done();

  for (const reduce of [false, true]) {
    p = await gallery('Popup', { open: 'menu', reduce });
    await sleep(400);
    const frames = await brightness(p, () => p.getByRole('button', { name: /^Block Sam/ }).click(), 900);
    const start = frames[0];
    check(`the page stays dim from one popup to the next${reduce ? ', with Reduce Motion' : ''}`, frames.length > 1 && Math.max(...frames) < start + 12, `${Math.round(start)}, at most ${Math.round(Math.max(...frames))}`);
    check('the focus is in the second one', await p.evaluate(() => document.activeElement?.closest('[role=dialog]')?.getAttribute('aria-label') === 'Block Sam?'));
    await p.done();
  }
}

async function move() {
  for (const [w, scale] of [[390, 1], [320, 2]]) {
    const p = await gallery('Timeline', { w, scale });
    let off = 0;
    for (const press of [null, 'Add a day', 'Add a day', 'Drop the first', 'One in front']) {
      if (press) await p.getByRole('button', { name: press }).click();
      await sleep(400);
      off = Math.max(
        off,
        await p.evaluate(() => {
          const list = document.querySelector('[aria-label="A story that grows"]');
          const middle = (r) => r.top + r.height / 2;
          const beads = [...list.querySelectorAll('circle')].map((c) => middle(c.getBoundingClientRect()));
          const lines = [...list.querySelectorAll('[role=listitem]')].filter((i) => !i.querySelector('img, svg')).map((i) => {
            const words = document.createRange();
            words.selectNodeContents([...i.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent));
            return middle(words.getClientRects()[0]);
          });
          return beads.length === lines.length ? Math.max(...beads.map((b, i) => Math.abs(b - lines[i]))) : 999;
        }),
      );
    }
    check(`${w} at ${scale * 100}%: the beads stay on their lines`, off <= 2, `${Math.round(off)}px off`);
    await p.done();
  }

  let p = await gallery('Motion');
  await p.getByRole('button', { name: 'Add on top' }).click();
  await sleep(1500);
  const row = await p.evaluate(() => {
    const box = [...document.querySelectorAll('div')].find((e) => e.children.length === 0 && e.textContent === 'Noor').parentElement;
    return `${getComputedStyle(box).position} ${getComputedStyle(box).opacity}`;
  });
  check('a row that joined a list stays in the flow', row === 'relative 1', row);
  await p.done();

  p = await gallery('Toast', { open: '1' });
  await sleep(400);
  const gap = await p.evaluate(() => {
    const words = [...document.querySelectorAll('[role=status], [aria-live]')].filter((e) => e.textContent === 'Removed Agrim.').at(-1);
    return Math.round(window.innerHeight - words.closest('[style], div').parentElement.getBoundingClientRect().bottom);
  });
  check('a toast on a bare screen stands 28px over its foot', gap >= 28 && gap <= 32, `${gap}px`);
  await p.shot('toast');
  // It came where the pointer rests: only a toast with something to press waits for the pointer.
  await p.mouse.move(195, 844 - 28 - 20);
  await sleep(5000);
  const stays = await p.evaluate(() => [...document.querySelectorAll('[role=status]')].some((e) => e.textContent === 'Removed Agrim.' && e.getBoundingClientRect().bottom > innerHeight - 60));
  check('a toast under a resting pointer goes, too', !stays);
  await p.done();
}

async function targets() {
  const p = await gallery('Button');
  await p.goto(`${base}/dev/gallery?scheme=light`, { waitUntil: 'domcontentloaded', timeout: 180000 });
  await p.getByTestId('section-Popup').waitFor({ timeout: 120000 });
  await sleep(3000);
  const small = await p.evaluate(async () => {
    const seen = new Map();
    // A link is a word in a sentence: as tall as its line, or 48px where it stands alone (LegalLine).
    for (const e of document.querySelectorAll('button, [role=button], [role=radio], [role=tab], [role=checkbox], [role=switch]')) {
      if (!e.getClientRects().length || e.matches('[disabled], [aria-disabled=true]')) continue;
      e.scrollIntoView({ block: 'center' });
      await new Promise((r) => requestAnimationFrame(r));
      const r = e.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      const hit = (dx, dy) => {
        const at = document.elementFromPoint(x + dx, y + dy);
        return at !== null && (e === at || e.contains(at));
      };
      // The thread between two people I introduced lies under the faces: one of them, or You, may take
      // one of its sides, and nothing else may lie over it.
      const thread = (e.getAttribute('aria-label') ?? '').startsWith('You introduced ');
      if (!thread && !hit(0, 0)) continue;
      const face = (dx, dy) => document.elementFromPoint(x + dx, y + dy)?.closest('[role=button]');
      const sides = [[-23, 0], [23, 0], [0, -23], [0, 23]].filter(([dx, dy]) => !hit(dx, dy));
      const missed = thread && hit(0, 0) && sides.length <= 1 && sides.every(([dx, dy]) => face(dx, dy)) ? [] : sides;
      if (missed.length) seen.set(`${e.closest('[data-testid^="section-"]')?.dataset.testid.slice(8) ?? 'gallery'}: ${(e.getAttribute('aria-label') ?? e.textContent).slice(0, 40)} ${Math.round(r.width)}x${Math.round(r.height)}`, missed.length);
    }
    return [...seen.keys()];
  });
  check('every control is 48px to press', small.length === 0, small.join('; '));
  await p.done();
}

async function offline() {
  const p = await gallery('ScreenState');
  const tries = () => p.getByText(/Tried again: \d/).textContent();
  await p.getByRole('button', { name: 'Try again' }).first().waitFor();
  const buttons = await p.getByRole('button', { name: 'Try again' }).count();
  await p.context().setOffline(true);
  await sleep(1200);
  check('offline: it says so and offers no "Try again"', buttons > 0 && (await p.getByRole('button', { name: 'Try again' }).count()) === 0 && (await tries()).endsWith(' 0'), await tries());
  await p.shot('offline');
  await p.context().setOffline(false);
  await sleep(1200);
  check('back online: it tries once by itself', (await tries()).endsWith(' 1'), await tries());
  await p.done();
}

const parts = { keys, text, popup, move, targets, offline };
for (const [name, run] of Object.entries(parts)) {
  if (args.only && args.only !== name) continue;
  console.log(`\n${name}`);
  await run().catch((e) => check(`${name} ran to its end`, false, e.message.split('\n')[0]));
}
await browser.close();
console.log(`\n${failed ? `${failed} failed` : 'all passed'}. Screenshots: ${out}`);
process.exit(failed ? 1 : 0);
