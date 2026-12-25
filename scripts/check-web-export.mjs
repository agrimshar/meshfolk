// Looks at the exported web build before it goes anywhere. `npm run export:web` runs it.
//
//   node scripts/check-web-export.mjs [--dir=dist] [--release]
//
// It fails when a page would break for a person: an address without its page, a page without a
// title or without its plain text, an inline script that the Content-Security-Policy would block, a
// header, a public file or a picture that is missing, a screen that comes as a download of its own,
// a font that shares a slow line with the app's script.
// It also lists what the owner still has to fill in. --release (before a deploy)
// fails on the facts of src/features/legal/owner.ts too: a public page must not say
// "[Help email address]". A placeholder in public/.well-known never fails: until it is filled in,
// links open the web app instead of the installed one.
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const dir = path.resolve(args.find((a) => a.startsWith('--dir='))?.slice('--dir='.length) ?? 'dist');
const release = args.includes('--release');

const problems = [];
const missing = [];
const read = (file) => readFileSync(path.join(dir, file), 'utf8');

if (!existsSync(path.join(dir, 'server/_expo/routes.json'))) {
  console.error(`No route table in ${dir}/server: export with \`npm run export:web\`, not with \`expo export\` alone.`);
  process.exit(1);
}

// Every address that a link, a reload or a QR code opens has its page.
const table = JSON.parse(read('server/_expo/routes.json'));
const pageFor = (address) => table.htmlRoutes.find((route) => new RegExp(route.namedRegex).test(address));
const id = '00000000-0000-4000-8000-000000000000';
const addresses = ['/', '/c/some-token', `/chat/${id}`, `/person/${id}`, `/intro/${id}`, '/network', '/meet', '/inbox', '/profile'];
for (const address of [...addresses, '/sign-in', '/terms', '/privacy', '/help', '/help/rules', '/help/child-safety', '/help/delete-account']) {
  if (!pageFor(address)) problems.push(`${address} has no page`);
}

// The headers, from the table that the hosting reads.
const headers = Object.fromEntries(Object.entries(table.headers ?? {}).map(([name, value]) => [name.toLowerCase(), String(value)]));
for (const name of ['content-security-policy', 'referrer-policy', 'x-content-type-options', 'permissions-policy']) {
  if (!headers[name]) problems.push(`no ${name} header`);
}
const policy = headers['content-security-policy'] ?? '';
if (/'unsafe-eval'/.test(policy)) problems.push('the policy allows eval');
if (!/connect-src [^;]*wss?:/.test(policy)) problems.push('the policy does not let the app reach Supabase: is EXPO_PUBLIC_SUPABASE_URL set?');

// Every page: one title, words for a reader without JavaScript (src/shell/PlainPage.web.tsx), and
// inline scripts that the policy knows.
const scripts = readdirSync(path.join(dir, 'client/_expo/static/js/web')).filter((file) => file.endsWith('.js'));
const later = new Set();
// The one script that may wait: the decoder of Scan, which most browsers never need (webBarcodeDetector.ts).
const onDemand = (file) => read(`client/_expo/static/js/web/${file}`).slice(0, 2000).includes('prepareZXingModule');
const pages = readdirSync(path.join(dir, 'server'), { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.html'));
for (const page of pages) {
  const html = read(path.join('server', page));
  const titles = [...html.matchAll(/<title[^>]*>([^<]*)<\/title>/g)].map((m) => m[1]);
  if (titles.length !== 1 || !titles[0]) problems.push(`${page} has ${titles.length} titles: src/shell/pageMeta.ts`);
  const plain = /<noscript>([\s\S]*?)<\/noscript>/.exec(html)?.[1] ?? '';
  const legal = /^(terms|privacy|help(\/[a-z-]+)?)(\/index)?\.html$/.test(page.replaceAll(path.sep, '/'));
  if (!plain.includes('<h1>')) problems.push(`${page} says nothing without JavaScript`);
  else if (legal && !plain.includes('<h2>')) problems.push(`${page} does not have its text without JavaScript`);
  if (/<link[^>]*as="font"|@font-face/.test(html)) problems.push(`${page} names a font file: only the running app may (src/theme/useAppFonts.web.ts)`);
  for (const file of scripts) if (!html.includes(`/_expo/static/js/web/${file}"`) && !onDemand(file)) later.add(file);
  for (const [, attributes, script] of html.matchAll(/<script([^>]*)>([\s\S]*?)<\/script>/g)) {
    if (/\bsrc=/.test(attributes) || /type="application\/(ld\+)?json"/.test(attributes)) continue;
    const hash = `sha256-${createHash('sha256').update(script).digest('base64')}`;
    if (!policy.includes(hash)) problems.push(`${page} has an inline script that the policy blocks. Its hash for scripts/web-headers.js: ${hash}`);
  }
}

// Every page loads the whole app. A script that some page does not name is fetched when a screen
// needs it: offline, or in a tab from before the last deploy, that fails and takes the app with it.
if (later.size > 0) problems.push(`${later.size} scripts are loaded only when a screen needs them (${[...later].slice(0, 3).join(', ')}): keep asyncRoutes off in app.config.js`);
for (const file of scripts) {
  // Every picture, font and sound that the app asks for is there under the name it asks for. The
  // exporter names a picture without its @2x, so one that has only that size needs a plain copy too.
  for (const [, asset] of read(`client/_expo/static/js/web/${file}`).matchAll(/["'](\/assets\/[^"'?]+\.[a-z0-9]{2,5})["']/g)) {
    if (!existsSync(path.join(dir, 'client', decodeURIComponent(asset)))) problems.push(`client${asset} is missing`);
  }
}

for (const file of ['scan/zxing_reader.wasm', 'manifest.webmanifest', 'favicon.ico', 'icons/icon-512.png', '.well-known/apple-app-site-association', '.well-known/assetlinks.json']) {
  if (!existsSync(path.join(dir, 'client', file))) problems.push(`client/${file} is missing`);
}

// What only the owner can fill in.
const owner = readFileSync(new URL('../src/features/legal/owner.ts', import.meta.url), 'utf8');
const facts = [...owner.matchAll(/^\s+(\w+): '(\[[^']*\])',$/gm)].map((m) => m[1]);
if (facts.length > 0) missing.push(`src/features/legal/owner.ts: ${facts.join(', ')} (shown on the public pages)`);
for (const file of ['apple-app-site-association', 'assetlinks.json']) {
  if (/REPLACE_WITH_/.test(readFileSync(new URL(`../public/.well-known/${file}`, import.meta.url), 'utf8'))) {
    missing.push(`public/.well-known/${file} (until then links open the web app, not the installed one)`);
  }
}

console.log(`Checked ${pages.length} pages in ${dir}.`);
if (missing.length > 0) console.log(`Still to fill in by the owner:\n${missing.map((line) => `  - ${line}`).join('\n')}`);
if (release && facts.length > 0) problems.push('the owner facts are not filled in, so this build is not ready to be released');
if (problems.length > 0) {
  console.error(`${problems.length} problem${problems.length === 1 ? '' : 's'}:\n${[...new Set(problems)].map((line) => `  - ${line}`).join('\n')}`);
  process.exit(1);
}
