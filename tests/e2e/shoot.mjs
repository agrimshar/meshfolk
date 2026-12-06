// Screenshot tool for the web build at the design size (390 by 844, 2x).
//
//   node tests/e2e/shoot.mjs <outDir> <name>=<path>[@dark][@full] ...
//
// Example:
//   node tests/e2e/shoot.mjs /tmp/shots "chip=/dev/gallery?only=TagChip" "chip-dark=/dev/gallery?only=TagChip&scheme=dark@dark"
//
// @dark sets the browser to the dark colour scheme. @full grows the page to its scroll height.
// MESHFOLK_WEB_URL overrides the base URL (default http://localhost:8081).
// Prints console errors and warnings from each page; "no console errors" when clean.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const [out, ...shots] = process.argv.slice(2);
if (!out || shots.length === 0) {
  console.error('usage: node shoot.mjs <outDir> <name>=<path>[@dark][@full] ...');
  process.exit(2);
}
const base = process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081';
mkdirSync(out, { recursive: true });

const browser = await chromium.launch();
const logs = [];
try {
  for (const spec of shots) {
    const eq = spec.indexOf('=');
    const name = spec.slice(0, eq);
    const [path, ...flags] = spec.slice(eq + 1).split('@');
    const dark = flags.includes('dark');
    const full = flags.includes('full');
    const ctx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      colorScheme: dark ? 'dark' : 'light',
    });
    const page = await ctx.newPage();
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${name}] ${m.type()}: ${m.text().slice(0, 300)}`);
    });
    page.on('pageerror', (e) => logs.push(`[${name}] pageerror: ${e.message.slice(0, 300)}`));
    await page.goto(base + path, { waitUntil: 'networkidle', timeout: 120000 });
    await page.waitForTimeout(1500);
    if (full) {
      const h = await page.evaluate(() => {
        const els = [...document.querySelectorAll('div')].filter(
          (d) => d.scrollHeight > d.clientHeight + 10 && getComputedStyle(d).overflowY !== 'visible',
        );
        return Math.max(844, ...els.map((d) => d.scrollHeight + 200));
      });
      await page.setViewportSize({ width: 390, height: Math.min(h, 30000) });
      await page.waitForTimeout(1200);
    }
    await page.screenshot({ path: `${out}/${name}.png` });
    console.log('shot', `${out}/${name}.png`, page.url());
    await ctx.close();
  }
} finally {
  await browser.close();
}
console.log(logs.join('\n') || 'no console errors');
