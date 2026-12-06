// A fake camera for Chromium: a Y4M video file that shows one QR code, and a QR decoder for
// screenshots.
//
// Chromium reads the file given by --use-file-for-fake-video-capture each time a capture
// starts (checked 2026-12-05), so one browser can scan many codes: write the file, then
// open the scanner. Every launch that can open a camera must pass FAKE_CAMERA_ARGS, so a
// test never opens the machine's real camera.
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';

import { repoRoot } from './env.mjs';

const require = createRequire(`${repoRoot}/package.json`);
const jsQR = require('jsqr');
const { PNG } = require('pngjs');

export function fakeCameraArgs(videoFile) {
  return ['--use-fake-device-for-media-stream', `--use-file-for-fake-video-capture=${videoFile}`];
}

/** Decode the QR code in a PNG buffer, or null. */
export function decodeQr(png) {
  const img = PNG.sync.read(png);
  const res = jsQR(new Uint8ClampedArray(img.data), img.width, img.height, { inversionAttempts: 'attemptBoth' });
  return res ? res.data : null;
}

/**
 * Write a Y4M video (Chromium's fake camera format) that shows the PNG centred on a light
 * ground, or a plain grey picture with no code when png is null.
 */
export function writeY4m(file, png, { w = 640, h = 480, codeSize = 360, frames = 6 } = {}) {
  const rgb = new Uint8Array(w * h * 3).fill(235);
  if (png) {
    const img = PNG.sync.read(png);
    const x0 = Math.floor((w - codeSize) / 2);
    const y0 = Math.floor((h - codeSize) / 2);
    for (let y = 0; y < codeSize; y++) {
      for (let x = 0; x < codeSize; x++) {
        const sx = Math.floor((x * img.width) / codeSize);
        const sy = Math.floor((y * img.height) / codeSize);
        const si = (sy * img.width + sx) * 4;
        const di = ((y0 + y) * w + (x0 + x)) * 3;
        rgb[di] = img.data[si];
        rgb[di + 1] = img.data[si + 1];
        rgb[di + 2] = img.data[si + 2];
      }
    }
  } else {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const v = 90 + Math.floor((x / w) * 60);
        rgb.set([v, v + 6, v - 10], (y * w + x) * 3);
      }
    }
  }
  const Y = new Uint8Array(w * h);
  const U = new Uint8Array((w / 2) * (h / 2));
  const V = new Uint8Array((w / 2) * (h / 2));
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 3;
      Y[y * w + x] = clamp(0.299 * rgb[i] + 0.587 * rgb[i + 1] + 0.114 * rgb[i + 2]);
    }
  }
  for (let y = 0; y < h / 2; y++) {
    for (let x = 0; x < w / 2; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      for (const [dx, dy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
        const i = ((2 * y + dy) * w + (2 * x + dx)) * 3;
        r += rgb[i];
        g += rgb[i + 1];
        b += rgb[i + 2];
      }
      r /= 4;
      g /= 4;
      b /= 4;
      U[y * (w / 2) + x] = clamp(-0.169 * r - 0.331 * g + 0.5 * b + 128);
      V[y * (w / 2) + x] = clamp(0.5 * r - 0.419 * g - 0.081 * b + 128);
    }
  }
  const header = Buffer.from(`YUV4MPEG2 W${w} H${h} F10:1 Ip A1:1 C420jpeg\n`);
  const frame = Buffer.concat([Buffer.from('FRAME\n'), Buffer.from(Y), Buffer.from(U), Buffer.from(V)]);
  writeFileSync(file, Buffer.concat([header, ...Array(frames).fill(frame)]));
}
