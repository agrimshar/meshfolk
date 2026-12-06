// The Connected chime (F12): a warm two-note chime, made here so there is no licensing
// question. A 44.1 kHz mono 16-bit WAV: a sine at 660 Hz, then one at 880 Hz 120 ms later,
// each with a 6 ms attack and an exponential decay, a quiet second harmonic for warmth,
// 0.7 s long, peak at -3 dBFS. macOS afconvert turns it into AAC in an .m4a.
//
//   node scripts/make-chime.mjs            writes assets/sounds/connected.m4a (macOS)
//   node scripts/make-chime.mjs --wav <f>  writes only the WAV to <f> (any OS)
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const RATE = 44100;
const LENGTH_S = 0.7;
const PEAK = 10 ** (-3 / 20); // -3 dBFS
/** [frequency Hz, start s, level]. */
const NOTES = [
  [660, 0, 1],
  [880, 0.12, 0.9],
];
const ATTACK_S = 0.006;
const DECAY_S = 0.16; // time constant of the exponential decay
const HARMONIC = 0.12; // second harmonic level, relative to the note
const FADE_OUT_S = 0.03; // the last 30 ms go to silence, so the file ends at zero

export function chimeSamples() {
  const n = Math.round(RATE * LENGTH_S);
  const out = new Float64Array(n);
  for (const [freq, start, level] of NOTES) {
    const from = Math.round(start * RATE);
    for (let i = from; i < n; i++) {
      const t = (i - from) / RATE;
      const env = Math.min(1, t / ATTACK_S) * Math.exp(-t / DECAY_S);
      const wave = Math.sin(2 * Math.PI * freq * t) + HARMONIC * Math.sin(2 * Math.PI * 2 * freq * t);
      out[i] += level * env * wave;
    }
  }
  for (let i = 0; i < n; i++) {
    const left = (n - 1 - i) / RATE;
    if (left < FADE_OUT_S) out[i] *= left / FADE_OUT_S;
  }
  let max = 0;
  for (const v of out) max = Math.max(max, Math.abs(v));
  return out.map((v) => (v / max) * PEAK);
}

export function wavBytes(samples) {
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((v, i) => data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), i * 2));
  const head = Buffer.alloc(44);
  head.write('RIFF', 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write('WAVE', 8);
  head.write('fmt ', 12);
  head.writeUInt32LE(16, 16); // fmt chunk size
  head.writeUInt16LE(1, 20); // PCM
  head.writeUInt16LE(1, 22); // mono
  head.writeUInt32LE(RATE, 24);
  head.writeUInt32LE(RATE * 2, 28); // byte rate
  head.writeUInt16LE(2, 32); // block align
  head.writeUInt16LE(16, 34); // bits per sample
  head.write('data', 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

const args = process.argv.slice(2);
const wavAt = args.indexOf('--wav');
if (wavAt >= 0) {
  writeFileSync(args[wavAt + 1], wavBytes(chimeSamples()));
} else {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const out = args[0] ?? path.join(root, 'assets/sounds/connected.m4a');
  const work = mkdtempSync(path.join(tmpdir(), 'meshfolk-chime-'));
  const wav = path.join(work, 'connected.wav');
  try {
    writeFileSync(wav, wavBytes(chimeSamples()));
    mkdirSync(path.dirname(out), { recursive: true });
    // AAC-LC in an MPEG-4 audio file, 64 kbit/s, mono 44.1 kHz kept from the WAV.
    execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '64000', wav, out], { stdio: 'inherit' });
    console.log(`wrote ${out}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}
