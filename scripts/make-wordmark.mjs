// Cuts the meshfolk logo out of its card.
//
//   node scripts/make-wordmark.mjs
//
// Source: assets/brand/meshfolk-logo-card.svg (the owner's logo card: the lockup at two
// sizes on a cream card). The large lockup is the first seven paths: the hand-drawn pill,
// the mark (four nodes and their links, stroked) and "meshfolk" as outlines. This writes
// that lockup alone, cropped to the pill:
//
//   assets/brand/wordmark.svg       ink pill, cream mark and letters (as on the card)
//   assets/brand/wordmark-dark.svg  the same two colours swapped, for the dark theme
//
// src/components/Wordmark.tsx draws them. Run this again when the card changes.
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = readFileSync(join(root, 'assets/brand/meshfolk-logo-card.svg'), 'utf8');

const INK = '#2F3420';
const CREAM = '#F6F1E5';
const PATHS = 7;
/** Room around the pill, in card units, so its edge is not cut. */
const PAD = 0.5;

const paths = [...source.matchAll(/<path\b[^>]*\/>/g)].map((m) => m[0]).slice(0, PATHS);
if (paths.length !== PATHS) throw new Error(`Expected ${PATHS} paths in the card, found ${paths.length}.`);
const [pill] = paths;
if (!pill.includes(`fill="${INK}"`)) throw new Error('The first path is not the ink pill.');

// The pill uses absolute M and C commands only, so its numbers are x, y pairs.
const d = /\bd="([^"]+)"/.exec(pill)[1];
if (/[^MCZ0-9.\s-]/.test(d)) throw new Error('The pill path uses a command this script does not read.');
const numbers = d.match(/-?\d+(?:\.\d+)?/g).map(Number);
const xs = numbers.filter((_, i) => i % 2 === 0);
const ys = numbers.filter((_, i) => i % 2 === 1);
const round = (n) => Math.round(n * 1000) / 1000;
const box = {
  x: round(Math.min(...xs) - PAD),
  y: round(Math.min(...ys) - PAD),
  width: round(Math.max(...xs) - Math.min(...xs) + PAD * 2),
  height: round(Math.max(...ys) - Math.min(...ys) + PAD * 2),
};

function lockup(swap) {
  const body = paths
    .map((p) => (swap ? p.replaceAll(INK, '\u0000').replaceAll(CREAM, INK).replaceAll('\u0000', CREAM) : p))
    .join('\n');
  return `<svg width="${box.width}" height="${box.height}" viewBox="${box.x} ${box.y} ${box.width} ${box.height}" fill="none" xmlns="http://www.w3.org/2000/svg">\n${body}\n</svg>\n`;
}

writeFileSync(join(root, 'assets/brand/wordmark.svg'), lockup(false));
writeFileSync(join(root, 'assets/brand/wordmark-dark.svg'), lockup(true));
console.log(`wordmark: ${box.width} x ${box.height} (aspect ${round(box.width / box.height)})`);
