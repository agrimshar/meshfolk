// Scan test for the QR code (src/components/QRCode.tsx).
//
// Renders the QRCode gallery section in Chromium, screenshots each code the way a camera
// sees it (the code plus 24px of the screen around it) at 1x and 2x, light and dark, and
// decodes every image with two independent decoders: jsQR (pure JavaScript) and
// zxing-wasm (zxing-cpp compiled to WebAssembly). Every image must decode to the exact
// link. Codes: the two fixed gallery samples (a 70-character production link and a
// 114-character link with a 60-character host) and 8 more links with seeded random
// tokens, passed to the gallery with ?qr=.
//
// A margin case paints a plate-coloured ring around the disc so the clear circle is 2
// modules wider in radius than the component leaves it, and both decoders must still
// read the code.
//
// Every case runs at the design's 240px. The links Meshfolk makes (an origin of up to 38
// characters, so version 8 at level H: 49 modules) run again at 192px, the smallest Meet
// draws on a short window (theme layout.meetCodeMin; the gallery's ?qrSize=min): 3.66px a
// module (4.59 at 240), with the same 1.2-module quiet zone and disc. The 114-character
// links (version 10) are 3.16px a module at 192; jsQR misses some of them in dark at 1x and
// 2x (measured 2026-12-06: 2 of 3 at 192, 1 of 3 at 1x at 208), so they run at 240 only.
//
// Why the finder eyes are solid (QRCode.tsx eye()), measured 2026-12-05 on these 10 links,
// each image decoded at 64 crop offsets:
//   eyes from separate rounded modules, as Meet.html draws them:
//     jsQR 2-9% at 2x and 3x (70-char links); zxing 54% dark 2x (70-char), 73-81% at
//     1x and 2x (114-char). The design's own Meet.html code fails both at 1x, 2x and 3x.
//   solid eyes: jsQR 97-100%, zxing 100% at 1x, 2x and 3x, light and dark.
//
//   node --test tests/e2e/qrcode-scan.mjs
//
// The name has no .test. on purpose: unit-test runners (vitest, node --test with no
// paths) skip it, since it needs the dev server and a browser.
//
// Needs the web dev server (MESHFOLK_WEB_URL, default http://localhost:8081) and the root
// dev dependencies jsqr, zxing-wasm, pngjs. QR_SHOTS=<dir> keeps the screenshots.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { after, before, describe, test } from 'node:test';

import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const jsQR = require('jsqr');
const { PNG } = require('pngjs');
const { create: createQR } = require('qrcode');
const { prepareZXingModule, readBarcodes } = await import('zxing-wasm/reader');
// The package fetches its decoder from a CDN unless it is given one: use the file that came with it.
prepareZXingModule({ overrides: { wasmBinary: readFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm')) } });

const BASE = process.env.MESHFOLK_WEB_URL ?? 'http://localhost:8081';
const SHOTS = process.env.QR_SHOTS;
if (SHOTS) mkdirSync(SHOTS, { recursive: true });

// The same two strings as src/dev/gallery/sections/QRCode.tsx.
const PRODUCTION = 'https://app.meshfolk.com/c/jDseeMON8y8f1_4UE3d2Dvt3NlvqcbtKby8-cw7uiYk';
const LONG_HOST =
  'https://connect.meshfolk-staging-euw12.preview.long-example-host.net/c/KGPHgXdgpkUFPjYkUykdzGSsGmB9L3gKTyEa3Mz6kF4';

/** 32 seeded pseudo-random bytes as base64url (43 characters), like create_qr_token(). */
function seededToken(seed) {
  let s = seed >>> 0 || 1;
  const bytes = Buffer.alloc(32);
  for (let i = 0; i < 32; i++) {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    bytes[i] = s & 0xff;
  }
  return bytes.toString('base64url');
}
const EXTRA = [
  ...[1, 2, 3, 4, 5, 6].map((i) => `https://app.meshfolk.com/c/${seededToken(i * 7919)}`),
  ...[7, 8].map((i) => `https://connect.meshfolk-staging-euw12.preview.long-example-host.net/c/${seededToken(i * 7919)}`),
];
const CODES = [
  { id: 'qr-production', name: 'production', link: PRODUCTION },
  { id: 'qr-long-host', name: 'long-host', link: LONG_HOST },
  ...EXTRA.map((link, i) => ({ id: `qr-extra-${i}`, name: `seeded-${i + 1}`, link })),
];

// Geometry of the drawing at 240px (QRCode.tsx): 2px border, 1.2-module quiet zone,
// 46px disc, clear circle = disc radius + 1 module. The disc scales with the code.
const SIZE = 240;
/** theme layout.meetCodeMin: Meet's smallest code (src/features/meet/meetLayout.ts). */
const MIN_SIZE = 192;
const BORDER = 2;
const DISC = 46;
const PAD = 24;

/** The codes each size must read: every link at 240; at Meet's smallest, version 8 and under. */
const codesAt = (size) => (size === SIZE ? CODES : CODES.filter((c) => createQR(c.link, { errorCorrectionLevel: 'H' }).version <= 8));

function pitchFor(link, size = SIZE) {
  const n = createQR(link, { errorCorrectionLevel: 'H' }).modules.size;
  return (size - 2 * BORDER) / (n + 2.4);
}

async function decode(png) {
  const img = PNG.sync.read(png);
  const pixels = new Uint8ClampedArray(img.data.buffer, img.data.byteOffset, img.data.length);
  const js = jsQR(pixels, img.width, img.height);
  const zx = await readBarcodes(new Uint8Array(png), { formats: ['QRCode'], tryHarder: false, maxNumberOfSymbols: 1 });
  return {
    jsqr: js?.data ?? null,
    zxing: zx.find((r) => r.isValid)?.text ?? null,
    zxingVersion: zx.find((r) => r.isValid)?.version ?? null,
  };
}

let browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser?.close();
});

async function openGallery(scheme, scale, size = SIZE) {
  // 700 wide: the phone column (480) sits 110px in, so the 24px margin around a code is
  // never cut by the viewport edge.
  const ctx = await browser.newContext({ viewport: { width: 700, height: 900 }, deviceScaleFactor: scale, colorScheme: scheme });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const query = new URLSearchParams({ only: 'QRCode', scheme, ...(size === SIZE ? {} : { qrSize: 'min' }) });
  for (const link of EXTRA) query.append('qr', link);
  await page.goto(`${BASE}/dev/gallery?${query}`, { waitUntil: 'networkidle', timeout: 120000 });
  await page.locator(`[data-testid="${CODES.at(-1).id}"]`).waitFor({ timeout: 90000 });
  return { ctx, page, errors };
}

/** Screenshot of one code plus PAD px of the screen around it. */
async function shoot(page, id, file, size = SIZE) {
  const el = page.locator(`[data-testid="${id}"]`);
  await el.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'center' }));
  await page.waitForTimeout(50);
  const box = await el.boundingBox();
  assert.ok(box, `${id} not on the page`);
  assert.equal(Math.round(box.width), size, `${id} width`);
  const clip = { x: box.x - PAD, y: box.y - PAD, width: box.width + 2 * PAD, height: box.height + 2 * PAD };
  const viewport = page.viewportSize();
  assert.ok(clip.x >= 0 && clip.y >= 0 && clip.x + clip.width <= viewport.width && clip.y + clip.height <= viewport.height, `${id} clip inside the viewport`);
  const png = await page.screenshot({ clip });
  if (SHOTS) writeFileSync(`${SHOTS}/${file}.png`, png);
  return { png, box };
}

for (const size of [SIZE, MIN_SIZE]) for (const scheme of ['light', 'dark']) {
  for (const scale of [1, 2]) {
    describe(`${size}px ${scheme} ${scale}x`, () => {
      let session;
      before(async () => {
        session = await openGallery(scheme, scale, size);
      });
      after(async () => {
        await session?.ctx.close();
      });

      for (const code of codesAt(size)) {
        test(`${code.name} (${code.link.length} chars) decodes with jsQR and zxing`, async () => {
          const { png } = await shoot(session.page, code.id, `${code.name}-${size}-${scheme}-${scale}x`, size);
          const got = await decode(png);
          assert.equal(got.jsqr, code.link, `jsQR: ${code.link}`);
          assert.equal(got.zxing, code.link, `zxing: ${code.link}`);
        });
      }

      test('production link still decodes with the clear circle 2 modules wider', async () => {
        const { page } = session;
        const pitch = pitchFor(PRODUCTION, size);
        const disc = (DISC * size) / SIZE;
        const radius = disc / 2 + (1 + 2) * pitch;
        // A plate-coloured ring from the disc edge out to `radius`; the disc stays.
        await page.evaluate(
          ({ id, radius, disc }) => {
            const host = document.querySelector(`[data-testid="${id}"]`);
            const plate = getComputedStyle(host.firstElementChild).backgroundColor;
            const cover = document.createElement('div');
            cover.id = 'qr-margin-cover';
            Object.assign(cover.style, {
              position: 'absolute',
              boxSizing: 'border-box',
              left: `${host.offsetWidth / 2 - radius}px`,
              top: `${host.offsetHeight / 2 - radius}px`,
              width: `${2 * radius}px`,
              height: `${2 * radius}px`,
              borderRadius: '50%',
              border: `${radius - disc / 2}px solid ${plate}`,
              zIndex: 10,
            });
            host.style.position = 'relative';
            host.appendChild(cover);
          },
          { id: 'qr-production', radius, disc },
        );
        try {
          const { png } = await shoot(page, 'qr-production', `production-margin2-${size}-${scheme}-${scale}x`, size);
          const got = await decode(png);
          assert.equal(got.jsqr, PRODUCTION, 'jsQR');
          assert.equal(got.zxing, PRODUCTION, 'zxing');
        } finally {
          await page.evaluate(() => document.getElementById('qr-margin-cover')?.remove());
        }
      });

      test('no page errors', () => {
        assert.deepEqual(session.errors, []);
      });
    });
  }
}
