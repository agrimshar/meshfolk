#!/usr/bin/env node
// The checks that need no database and no browser, side by side: `npm run check`.
// One line per check as it ends, then the full output of the ones that failed. Exit 1 if any
// failed. CI runs this same command (.github/workflows/ci.yml); there nothing may be skipped.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** What it is, its npm script and, if it needs an install of its own, that folder. */
const CHECKS = [
  { name: 'types, app', script: 'typecheck' },
  { name: 'types, backend tests', script: 'typecheck:backend', needs: 'tests/backend' },
  { name: 'types, edge functions', script: 'check:functions' },
  { name: 'lint', script: 'lint' },
  { name: 'unit tests', script: 'test' },
  { name: 'design tokens', script: 'design:check' },
];

const width = Math.max(...CHECKS.map((c) => c.name.length));
const line = (state, name, note) => console.log(`${state.padEnd(8)}${name.padEnd(width + 2)}${note}`);

/** Runs one check. Resolves to { name, script, code, output }; code null: skipped. */
function run({ name, script, needs }) {
  if (needs && !existsSync(path.join(root, needs, 'node_modules'))) {
    const hint = `first run: npm --prefix ${needs} ci`;
    line(process.env.CI ? 'FAILED' : 'skipped', name, hint);
    return Promise.resolve({ name, script, code: process.env.CI ? 1 : null, output: hint });
  }
  return new Promise((resolve) => {
    const started = Date.now();
    let output = '';
    const child = spawn('npm', ['run', '--silent', script], { cwd: root, stdio: ['ignore', 'pipe', 'pipe'] });
    const add = (chunk) => (output += chunk);
    child.stdout.setEncoding('utf8').on('data', add);
    child.stderr.setEncoding('utf8').on('data', add);
    child.on('error', add);
    child.on('close', (code) => {
      line(code === 0 ? 'ok' : 'FAILED', name, `${((Date.now() - started) / 1000).toFixed(1)} s`);
      resolve({ name, script, code: code ?? 1, output });
    });
  });
}

const results = await Promise.all(CHECKS.map(run));
const failed = results.filter((r) => r.code);
const skipped = results.filter((r) => r.code === null);

for (const { name, script, output } of failed) console.log(`\n── ${name} (npm run ${script}) ──\n${output.trim()}`);

const count = `${results.length - failed.length - skipped.length} of ${results.length} checks passed`;
console.log(
  `\n${[count, failed.length && `failed: ${failed.map((r) => r.name).join('; ')}`, skipped.length && `${skipped.length} skipped`]
    .filter(Boolean)
    .join(', ')}`,
);
process.exit(failed.length ? 1 : 0);
