// Draws the app icon, the Android adaptive icon layers, the favicon and the splash marks
// from the meshfolk mark (the same shapes as src/components/MeshfolkMark.tsx, in the
// wordmark's proportions: a 26px disc holding a 14px mark).
//
//   node scripts/make-app-icons.mjs
//
// It writes assets/images/*.png. Run it again only when the mark or the two ground colours
// change. It draws with the Chromium that the end-to-end tests install
// (cd tests/e2e && npm install && npx playwright install chromium).
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { chromium } from '../tests/e2e/node_modules/playwright/index.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'assets', 'images');

// From mf/meshfolk-design-export/design-system/tokens.json: surface and on-surface.
const CREAM = '#f4efe4';
const OLIVE_BLACK = '#2f3420';
const OLIVE_NIGHT = '#1c1f13';

/** The mark alone, `size` px wide, stroked in `color`. The lowest node's stroke runs 0.2 units past the viewBox, so overflow stays visible. */
function mark(size, color) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="30 68 14 14" overflow="visible" fill="none" stroke="${color}" stroke-width="1.6">
    <circle cx="37" cy="75" r="2"/><circle cx="32.2" cy="71" r="1.2"/><circle cx="41.8" cy="71" r="1.2"/><circle cx="37" cy="80.2" r="1.2"/>
    <path d="M33.2 71.7L35.4 73.8M40.8 71.7L38.6 73.8M37 77V79"/>
  </svg>`;
}

/** A disc `diameter` px wide holding the mark, as in the wordmark (14 in 26). */
function disc(diameter, discColor, markColor) {
  return `<div style="width:${diameter}px;height:${diameter}px;border-radius:50%;background:${discColor};display:flex;align-items:center;justify-content:center">${mark(
    (diameter * 14) / 26,
    markColor,
  )}</div>`;
}

/** One picture: a `size` px square, `ground` behind (null: transparent), `inner` centred. */
const pictures = [
  // iOS and the stores: full square, no transparency. The system rounds the corners.
  { file: 'icon.png', size: 1024, ground: CREAM, inner: disc(560, OLIVE_BLACK, CREAM) },
  // Android adaptive icon: the launcher crops to the middle 66/108, so the disc stays inside it.
  { file: 'android-icon-foreground.png', size: 512, ground: null, inner: disc(250, OLIVE_BLACK, CREAM) },
  { file: 'android-icon-background.png', size: 512, ground: CREAM, inner: '' },
  // Themed icons use the alpha only: the mark by itself.
  { file: 'android-icon-monochrome.png', size: 432, ground: null, inner: mark(210, '#000000') },
  { file: 'favicon.png', size: 48, ground: null, inner: disc(48, OLIVE_BLACK, CREAM) },
  // Splash: shown 76pt wide (app.json), so 228px is its 3x size. One per theme.
  { file: 'splash-icon.png', size: 228, ground: null, inner: disc(228, OLIVE_BLACK, CREAM) },
  { file: 'splash-icon-dark.png', size: 228, ground: null, inner: disc(228, CREAM, OLIVE_NIGHT) },
];

const browser = await chromium.launch();
try {
  for (const { file, size, ground, inner } of pictures) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    await page.setContent(
      `<body style="margin:0;width:${size}px;height:${size}px;display:flex;align-items:center;justify-content:center;background:${
        ground ?? 'transparent'
      }">${inner}</body>`,
    );
    await page.screenshot({ path: path.join(out, file), omitBackground: ground === null });
    await page.close();
    console.log(`wrote assets/images/${file} (${size}px)`);
  }
} finally {
  await browser.close();
}
