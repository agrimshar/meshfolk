// Runs browser scripts one after another against one build: what CI runs, and one command for you.
//
//   node tests/e2e/run.mjs --group=people [--out=<dir>] [--engines=chromium,webkit]
//   node tests/e2e/run.mjs --only=chat,search            (scripts by name instead of a group)
//   node tests/e2e/run.mjs --group=people --base=http://localhost:8081   (an app that already runs)
//
// Without --base it builds first, once for every script it runs: a development build (the gallery,
// the harness and the stand-ins for a phone's parts exist only there) and, for the scripts that
// measure what people get, a production export. Both are served by lib/hosting.mjs, so nothing is
// built again while a script runs. A script that needs a seeded world gets it.
//
// Each script writes its log, screenshots and results into <out>/<script>. One line per script at
// the end (on GitHub also in the run's summary, with the lines that failed); exits 1 if one failed.
// A script that takes longer than its limit is stopped and counts as failed.
//
// GROUPS is the list of what runs in CI: `pull` on every pull request and on main (ci.yml), the rest
// every night (browser.yml). A new script needs a line here: without it no group starts.
import { execFileSync, spawn } from 'node:child_process';
import { appendFileSync, createWriteStream, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { parseArgs, repoRoot } from './lib/env.mjs';
import { startDevBuild } from './lib/hosting.mjs';

/** Groups run side by side in CI, each on a computer of its own: keep each under 20 minutes. */
const GROUPS = {
  // ci.yml, every pull request. Under 5 minutes each.
  'pull-chat': ['chat', 'qrcode-scan'],
  'pull-joining': ['joining'],
  'pull-meeting': ['meeting'],
  'pull-web-build': ['web-build'],
  // browser.yml, every night.
  acceptance: ['done-means'],
  session: ['session', 'data-layer'],
  inbox: ['inbox', 'asks', 'search'],
  people: ['people', 'memory', 'network'],
  meet: ['meet', 'tour', 'keyboard'],
  settings: ['settings', 'looks', 'components', 'introduce'],
  ai: ['ai-on', 'voice'],
  light: ['light'],
};

/** Minutes before it is stopped (twice what it takes), and what it needs that others do not. */
const SCRIPTS = {
  'ai-on': { minutes: 15 },
  asks: { minutes: 12 },
  chat: { minutes: 7 },
  components: { minutes: 8 },
  'data-layer': { minutes: 9, args: (out) => [out] },
  'done-means': { minutes: 30 },
  inbox: { minutes: 16 },
  introduce: { minutes: 8 },
  joining: { minutes: 8 },
  keyboard: { minutes: 12 },
  light: { minutes: 16, production: (dir) => `--dist=${dir}`, seed: ['--world=light', '--demo'] },
  looks: { minutes: 12 },
  meet: { minutes: 14 },
  meeting: { minutes: 9 },
  memory: { minutes: 8 },
  network: { minutes: 8 },
  people: { minutes: 20 },
  'qrcode-scan': { minutes: 6, test: true, args: () => [] },
  search: { minutes: 10 },
  session: { minutes: 20 },
  settings: { minutes: 12 },
  tour: { minutes: 14 },
  voice: { minutes: 8, seed: ['--world=voice'] },
  'web-build': { minutes: 11, production: (dir) => `--dir=${dir}` },
};

/** Tools, not checks. */
const NOT_CHECKS = ['run', 'shoot'];

const here = path.join(repoRoot, 'tests/e2e');
function checkThePlan() {
  const files = readdirSync(here).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4)).filter((f) => !NOT_CHECKS.includes(f));
  const planned = Object.values(GROUPS).flat();
  const workflows = ['ci.yml', 'browser.yml'].map((f) => readFileSync(path.join(repoRoot, '.github/workflows', f), 'utf8')).join('\n');
  const problems = [
    ...files.filter((f) => !planned.includes(f)).map((f) => `${f}.mjs is in no group`),
    ...planned.filter((f) => !files.includes(f)).map((f) => `there is no ${f}.mjs`),
    ...planned.filter((f, i) => planned.indexOf(f) !== i).map((f) => `${f}.mjs is in two groups`),
    ...planned.filter((f) => !SCRIPTS[f]).map((f) => `${f} has no time limit in SCRIPTS`),
    ...Object.keys(GROUPS).filter((g) => !workflows.includes(`"${g}"`)).map((g) => `no workflow runs the group ${g}`),
  ];
  if (problems.length) throw new Error(`tests/e2e/run.mjs is out of date:\n  ${problems.join('\n  ')}`);
}

checkThePlan();

const args = parseArgs();
const names = args.only ? String(args.only).split(',') : GROUPS[args.group];
if (!names || names.some((n) => !SCRIPTS[n])) {
  console.error(`Say what to run: --group=<${Object.keys(GROUPS).join('|')}> or --only=<${Object.keys(SCRIPTS).join(',')}>`);
  process.exit(2);
}
const out = path.resolve(String(args.out ?? path.join(tmpdir(), `meshfolk-browser-${Date.now().toString(36)}`)));
mkdirSync(out, { recursive: true });

const DEV_PORT = Number(args.port ?? 4198);
/** The address the codes of the production build hold: web-build.mjs serves it there. */
const PRODUCTION_URL = 'http://localhost:4199';
const onGitHub = Boolean(process.env.GITHUB_ACTIONS);

function build(what, flags, env, dir) {
  const started = Date.now();
  console.log(`building: ${what}`);
  execFileSync('npx', ['expo', 'export', '--platform', 'web', ...flags, '--output-dir', dir], {
    cwd: repoRoot,
    env: { ...process.env, EXPO_NO_TELEMETRY: '1', ...env },
    stdio: ['ignore', 'ignore', 'inherit'],
  });
  console.log(`built in ${Math.round((Date.now() - started) / 1000)} s`);
  return dir;
}

const builds = mkdtempSync(path.join(tmpdir(), 'meshfolk-builds-'));
let hosting = null;
let base = args.base ? String(args.base).replace(/\/$/, '') : null;
if (!base && names.some((n) => !SCRIPTS[n].production)) {
  base = `http://localhost:${DEV_PORT}`;
  // One file: the router's own splitting asks a dev server for each part.
  const env = { MESHFOLK_WEB_OUTPUT: 'single', EXPO_NO_BUNDLE_SPLITTING: '1', EXPO_PUBLIC_WEB_URL: base };
  hosting = await startDevBuild({ dir: build('development', ['--dev', '--no-minify'], env, path.join(builds, 'development')), port: DEV_PORT });
}
const production = names.some((n) => SCRIPTS[n].production)
  ? build('production', [], { MESHFOLK_WEB_BUILD: '1', EXPO_PUBLIC_WEB_URL: PRODUCTION_URL }, path.join(builds, 'production'))
  : null;

/** Runs one script to its end or its limit. */
function run(name) {
  const plan = SCRIPTS[name];
  const dir = path.join(out, name);
  mkdirSync(dir, { recursive: true });
  if (plan.seed) execFileSync('npm', ['--prefix', 'tests/backend', 'run', 'seed', '--', ...plan.seed], { cwd: repoRoot, stdio: 'ignore' });
  const own = plan.production ? [plan.production(production), `--out=${dir}`] : (plan.args?.(dir) ?? [`--out=${dir}`]);
  const child = spawn('node', [...(plan.test ? ['--test', '--test-reporter=spec'] : []), path.join(here, `${name}.mjs`), ...own], {
    cwd: repoRoot,
    env: {
      ...process.env,
      MESHFOLK_WEB_URL: base ?? '',
      EXPO_PUBLIC_WEB_URL: plan.production ? PRODUCTION_URL : base,
      ...(args.engines ? { E2E_ENGINES: String(args.engines) } : null),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
    // A group of its own: the time limit also ends the browsers it started.
    detached: true,
  });
  const started = Date.now();
  const log = createWriteStream(path.join(dir, 'log.txt'));
  let text = '';
  const hear = (chunk) => {
    text += chunk;
    log.write(chunk);
    process.stdout.write(chunk);
  };
  child.stdout.setEncoding('utf8').on('data', hear);
  child.stderr.setEncoding('utf8').on('data', hear);
  const signal = (kind) => {
    try {
      process.kill(-child.pid, kind);
    } catch {
      // It has ended.
    }
  };
  // First a chance to clean up (ai-on.mjs removes its container), then the end.
  const end = () => (signal('SIGTERM'), setTimeout(signal, 10_000, 'SIGKILL'));
  running = () => signal('SIGTERM');
  return new Promise((resolve) => {
    let late = false;
    const limit = setTimeout(() => ((late = true), end()), plan.minutes * 60_000);
    child.on('close', (code) => {
      clearTimeout(limit);
      log.end();
      const failed = text.split('\n').filter((l) => /\bFAIL\b|^\s*(not ok|✖)/.test(l)).map((l) => l.trim());
      if (late) failed.push(`stopped after ${plan.minutes} minutes`);
      if (code !== 0 && !failed.length) failed.push(...text.trim().split('\n').slice(-15));
      resolve({ name, ok: code === 0 && !late, seconds: Math.round((Date.now() - started) / 1000), failed, skipped: text.split('\n').filter((l) => /\bSKIP\b/i.test(l)).map((l) => l.trim()) });
    });
  });
}

let running = () => {};
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => (running(), process.exit(1)));

const results = [];
for (const name of names) {
  console.log(onGitHub ? `::group::${name}` : `\n── ${name}`);
  results.push(await run(name));
  if (onGitHub) console.log('::endgroup::');
}
await hosting?.stop();
rmSync(builds, { recursive: true, force: true });

console.log('');
for (const r of results) {
  console.log(`${r.ok ? 'ok    ' : 'FAILED'}  ${r.name.padEnd(12)} ${String(r.seconds).padStart(4)} s`);
  for (const line of r.failed) console.log(`          ${line}`);
  if (onGitHub && !r.ok) console.log(`::error title=${r.name}.mjs::${r.failed.join('%0A').slice(0, 3000)}`);
}
if (process.env.GITHUB_STEP_SUMMARY) {
  const cell = (text) => text.replaceAll('|', '\\|').replaceAll('<', '&lt;');
  const lines = ['| Script | Result | Seconds |', '| --- | --- | --- |'];
  for (const r of results) lines.push(`| ${r.name} | ${r.ok ? 'passed' : 'FAILED'} | ${r.seconds} |`);
  for (const r of results.filter((x) => !x.ok || x.skipped.length)) {
    lines.push('', `**${r.name}**`, '', ...[...r.failed, ...r.skipped].slice(0, 40).map((l) => `- ${cell(l.slice(0, 500))}`));
  }
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${lines.join('\n')}\n`);
}
console.log(`logs and screenshots: ${out}`);
process.exit(results.every((r) => r.ok) ? 0 : 1);
