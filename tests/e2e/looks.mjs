// The monsters and what they wear, in a browser: the pictures, the two pickers and the way there and
// back. Needs `npm run web`; `path` and `shots` need the local stack too, and make accounts of their own.
//   node tests/e2e/looks.mjs --out=<dir> [--base=http://localhost:8081] [--only=<part>,...]
//
// Parts: sheet   Every monster with every thing on, small and large, by day and by night
//                (sheet-light.png, sheet-dark.png): look at it after any change of a drawing.
//        grid    The two grids from 320 to 390 wide and at 200% text: nothing overlaps, the ring of
//                the picked one included; edges in line with the words around them; a 48px target;
//                every choice says what it looks like; one Tab stop each, and the arrow keys pick.
//        path    Olga presses "Another monster": the words follow the picture, and the account gets
//                what she saw. On Your profile she picks another with a beanie, saves, and it is
//                there after a reload. Closed without Save, it is not.
//        shots   The name step and the popup, light and dark, 390x844, 320x568, and 200% text.
import path from 'node:path';

import { chromium } from 'playwright';

import { lookOf, lookWords, MONSTERS, monsterOf, monsterWords, THINGS, thingOf, thingWords } from '../../src/lib/look.ts';
import { defaultOutDir, parseArgs, readEnv } from './lib/env.mjs';
import { about, createAccount, skipTour } from './lib/flows.mjs';
import { Person, sleep, waitFor } from './lib/person.mjs';
import { createReport, expect } from './lib/report.mjs';

const args = parseArgs();
const base = String(args.base ?? process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081').replace(/\/$/, '');
const stamp = Date.now().toString(36);
const R = createReport(path.resolve(String(args.out ?? defaultOutDir(stamp))));
const only = args.only ? String(args.only).split(',') : null;
const part = (name) => !only || only.includes(name);
const browser = await chromium.launch();

async function open({ w = 390, h = 844, dark = false, text = 1, scale = 2 } = {}) {
  const context = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: scale, colorScheme: dark ? 'dark' : 'light' });
  if (text !== 1) await context.addInitScript(largeText, text);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  return page;
}

function largeText(text) {
  const put = () => document.documentElement && (document.documentElement.style.fontSize = `${16 * text}px`);
  put();
  document.addEventListener('DOMContentLoaded', put);
}

async function gallery(options) {
  const page = await open(options);
  await page.goto(`${base}/dev/gallery?scheme=${options.dark ? 'dark' : 'light'}&only=WearGrid`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.getByRole('radio', { name: 'Beanie', exact: true }).waitFor({ timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  return page;
}

/** The circles of a grid as they are drawn, with the ring of the picked one, and its own box. */
const circles = (page, group) =>
  page.getByRole('radiogroup', { name: group, exact: true }).evaluate((element) => {
    const box = element.getBoundingClientRect();
    return {
      left: box.left,
      right: box.right,
      radios: [...element.querySelectorAll('[role="radio"]')].map((radio) => {
        const all = [...radio.querySelectorAll('div')].map((d) => d.getBoundingClientRect()).filter((r) => Math.abs(r.width - r.height) < 0.5);
        const own = radio.getBoundingClientRect();
        const picked = radio.getAttribute('aria-checked') === 'true';
        // The target reaches past a small disc: only a picked one has a ring that is drawn.
        const width = picked ? Math.max(own.width, ...all.map((r) => r.width)) : own.width;
        return { x: own.left + own.width / 2, y: own.top + own.height / 2, disc: own.width, r: width / 2, picked, name: radio.getAttribute('aria-label') };
      }),
    };
  });

/** Both grids of `page`, each with four of its choices picked in turn. Throws what is wrong. */
async function twoGrids(page) {
  const said = [];
  for (const [group, count, first] of [['Monster', MONSTERS, 4], ['Something to wear', THINGS, 5]]) {
    for (const pick of [1, first - 1, first, count - 1]) {
      const radio = page.getByRole('radiogroup', { name: group, exact: true }).getByRole('radio').nth(pick);
      await radio.click();
      const { left, right, radios } = await circles(page, group);
      expect(radios.length === count, `${radios.length} in ${group}`);
      expect(radios[pick].picked && radios.filter((r) => r.picked).length === 1, `${group} ${pick} is not the picked one`);
      let nearest = Infinity;
      for (const [i, a] of radios.entries()) for (const b of radios.slice(i + 1)) nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.y - b.y) - a.r - b.r);
      expect(nearest >= 2, `${group}: only ${nearest.toFixed(1)}px between two`);
      const pitch = Math.min(...radios.flatMap((a, i) => radios.slice(i + 1).map((b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)))));
      expect(pitch >= 47.9, `${group}: targets of 48 overlap, ${pitch.toFixed(1)}px from one to the next`);
      const [a, z] = [radios[0], radios[first - 1]];
      expect(Math.abs(a.x - a.disc / 2 - left) < 0.6 && Math.abs(z.x + z.disc / 2 - right) < 0.6, `${group}: not in line with its edges`);
      said.push(`${group[0]} ${radios[0].disc}px, ${nearest.toFixed(0)}px apart`);
    }
    const names = (await circles(page, group)).radios.map((r) => r.name);
    const words = Array.from({ length: count }, (_, i) => (group === 'Monster' ? `${monsterWords(i)}. ${i + 1} of ${MONSTERS}` : thingWords(i)));
    expect(JSON.stringify(names) === JSON.stringify(words), JSON.stringify(names));
  }
  return [...new Set(said)].join('; ');
}

if (part('sheet')) {
  for (const dark of [false, true]) {
    await R.check(`every monster with every thing on, ${dark ? 'by night' : 'by day'}`, async () => {
      // Tall enough for all of it: the gallery scrolls inside the window.
      const page = await gallery({ w: 430, h: 3600, dark });
      const sheet = page.getByTestId('every-look');
      const file = path.join(R.out, `sheet-${dark ? 'dark' : 'light'}.png`);
      await sheet.screenshot({ path: file });
      // Two sizes of each. What is worn is a drawing of its own over the monster's.
      const drawings = await sheet.locator('svg').count();
      expect(drawings === 2 * (MONSTERS * THINGS + MONSTERS * (THINGS - 1)), `${drawings} drawings`);
      await page.context().close();
      return file;
    });
  }
}

if (part('grid')) {
  for (const [w, text] of [[320, 1], [340, 1], [350, 1], [359, 1], [360, 1], [390, 1], [320, 2]]) {
    await R.check(`the two grids at ${w}${text === 2 ? ', 200% text' : ''}: apart, in line, in reach, in words`, async () => {
      // A popup is 40px narrower than the window on each side: the gallery is given that room.
      const page = await gallery({ w, h: 700, text });
      // The inside of a popup, 40px in from the window on each side.
      await page.getByRole('radiogroup').evaluateAll((all, width) => all.forEach((g) => (g.style.width = `${width}px`)), w - 80);
      const said = await twoGrids(page);
      await page.context().close();
      return said;
    });
  }
  await R.check('keys: one Tab stop in each grid, the arrow keys pick, round the end', async () => {
    const page = await gallery({});
    const now = () => page.evaluate(() => document.activeElement?.getAttribute('aria-label'));
    await page.getByRole('radio', { name: `${monsterWords(7)}. 8 of 8` }).click();
    await page.keyboard.press('ArrowRight');
    expect((await now()) === `${monsterWords(0)}. 1 of 8`, await now());
    await page.keyboard.press('Tab');
    expect((await now()) === 'Beanie', `Tab: ${await now()}`);
    await page.keyboard.press('ArrowDown');
    expect((await now()) === 'Scarf', `down: ${await now()}`);
    expect(await page.getByRole('radio', { name: 'Scarf', exact: true }).isChecked(), 'not picked');
    await page.context().close();
  });
}

async function person(name, options = {}) {
  const email = `looks-${stamp}.${name.toLowerCase()}@meshfolk.test`;
  return new Person({ browser, name, email, password: 'meshfolk-dev', base, env: readEnv(), scale: 2, ...options }).open();
}

const another = (p) => p.page.getByRole('button', { name: /^Another monster/ }).filter({ visible: true });
/** The look that the button says it shows now. */
async function shown(p) {
  const words = (await another(p).getAttribute('aria-label')).replace('Another monster. Now: ', '');
  return Array.from({ length: MONSTERS * THINGS }, (_, look) => look).find((look) => lookWords(look) === words);
}
const saved = async (p) => {
  const { avatar, wears } = (await p.rpc('get_my_profile')).body;
  return lookOf(avatar, wears);
};
const checked = (p, group) =>
  p.page.getByRole('radiogroup', { name: group, exact: true }).filter({ visible: true }).locator('[aria-checked="true"]').getAttribute('aria-label');
async function openPicker(p) {
  await p.goto('/profile', { ready: () => p.seen('Change avatar') });
  await p.tap(p.button('Change avatar'), 'Change avatar');
  expect(await p.waitSeen('Pick your monster'), 'no popup');
  await sleep(500);
}

if (part('path')) {
  const olga = await person('Olga');
  await R.check('"Another monster" changes the monster and what it wears, and says so; the account gets what she saw', async () => {
    await olga.goto('/', { ready: () => olga.seen('Continue with email') });
    await createAccount(olga);
    let look = await shown(olga);
    expect(thingOf(look) > 0, `a new person starts with nothing on: ${lookWords(look)}`);
    for (let i = 0; i < 3; i++) {
      await olga.tap(another(olga), 'another monster');
      const next = await shown(olga);
      expect(monsterOf(next) !== monsterOf(look) && next !== look, `${look} then ${next}`);
      look = next;
    }
    await R.shot(olga.page, 'name');
    await olga.fill('First name', 'Olga');
    await olga.tap(olga.button('Continue'));
    expect(await waitFor(() => olga.path() === '/sentence', { timeout: 30000 }), `at ${olga.path()}`);
    expect((await saved(olga)) === look, `saw ${look}, saved ${await saved(olga)}`);
    await about(olga, { sentence: 'I can help with cooking.' }, R, { end: '/meet' });
    await skipTour(olga);
    return lookWords(look);
  });
  await R.check('the popup starts at her own; a new one with a beanie on is saved with one press', async () => {
    const before = await saved(olga);
    await openPicker(olga);
    expect((await checked(olga, 'Monster')).startsWith(monsterWords(before)), await checked(olga, 'Monster'));
    expect((await checked(olga, 'Something to wear')) === thingWords(thingOf(before)), await checked(olga, 'Something to wear'));
    const pick = lookOf((monsterOf(before) + 3) % MONSTERS, thingOf(before) === 2 ? 5 : 2);
    await olga.tap(olga.page.getByRole('radio', { name: `${monsterWords(pick)}. ${monsterOf(pick) + 1} of 8`, exact: true }), 'monster');
    await olga.tap(olga.page.getByRole('radio', { name: thingWords(thingOf(pick)), exact: true }), 'thing');
    expect((await saved(olga)) === before, 'saved before Save');
    await R.shot(olga.page, 'picked');
    await olga.tap(olga.button('Save'));
    expect(await waitFor(async () => (await olga.dialogs()) === 0), 'the popup stays');
    expect((await saved(olga)) === pick, `picked ${pick}, saved ${await saved(olga)}`);
    await sleep(1500);
    await openPicker(olga);
    expect((await checked(olga, 'Monster')).startsWith(monsterWords(pick)), 'not there after a reload');
    for (const width of [320, 340, 359, 360, 390]) {
      await olga.page.setViewportSize({ width, height: 844 });
      await sleep(400);
      R.note(`the popup in ${width}: ${await twoGrids(olga.page)}`);
    }
    // Closed without Save.
    await olga.tap(olga.page.getByRole('radio', { name: 'Nothing', exact: true }), 'Nothing');
    await olga.closePopups();
    expect((await saved(olga)) === pick, 'closing saved it');
    return `${lookWords(before)} -> ${lookWords(pick)}`;
  });
  expect(olga.logs.length === 0, olga.logs.join('\n'));
  await olga.close();
}

if (part('shots')) {
  for (const [name, options, text] of [
    ['390-light', {}, 1],
    ['390-dark', { dark: true }, 1],
    ['320-light', { viewport: { width: 320, height: 568 } }, 1],
    ['320-dark', { viewport: { width: 320, height: 568 }, dark: true }, 1],
    ['320-text200', { viewport: { width: 320, height: 568 } }, 2],
    ['390-text200', {}, 2],
  ]) {
    await R.check(`${name}: the name step and the popup; nothing wider than the window`, async () => {
      const p = await person(`S${name}`, options);
      if (text !== 1) await p.ctx.addInitScript(largeText, text);
      const fits = async (what) =>
        expect(await p.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${what} is wider than the window`);
      await p.goto('/', { ready: () => p.seen('Continue with email') });
      await createAccount(p);
      await sleep(800);
      await R.shot(p.page, `name-${name}`);
      await fits('the name step');
      await p.fill('First name', 'Wilhelmina-Alexandrina Konstantinopolsky');
      await p.tap(p.button('Continue'));
      expect(await waitFor(() => p.path() === '/sentence', { timeout: 30000 }), `at ${p.path()}`);
      await openPicker(p);
      await R.shot(p.page, `popup-${name}`);
      await fits('the popup');
      await p.page.getByRole('radio', { name: 'Headphones', exact: true }).scrollIntoViewIfNeeded();
      await R.shot(p.page, `popup-${name}-end`);
      await p.close();
    });
  }
}

await browser.close();
process.exit(R.finish() ? 0 : 1);
