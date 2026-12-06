#!/usr/bin/env node
// The tag rule's two character lists, in the three places that hold the rule:
//   src/lib/tagRule.ts                 the app (source of the lists and of the code)
//   supabase/functions/ai/tagRule.ts   the `ai` Edge Function: a byte copy of the above
//   supabase/migrations/<newest with the block>.sql   private.tag_letters_and_digits() and
//                                      private.tag_marks(): the same lists as regular
//                                      expression brackets
//
//   node scripts/tag-chars.mjs --check          exit 1 if the three places differ (npm test runs it)
//   node scripts/tag-chars.mjs --copy           copy src/lib/tagRule.ts to the ai function after an edit
//   node scripts/tag-chars.mjs --write <file>   take new lists from this Node's Unicode data, write
//                                               them into src/lib/tagRule.ts and its copy, and into
//                                               the block of migration <file>. Use it only with a new
//                                               migration: an applied migration never changes.
//
// The lists, each only where toLowerCase() leaves the character as it is:
//   letters and digits   Unicode categories L and N (as the rule had them before marks)
//   marks                categories Mn and Mc that are not Default_Ignorable_Code_Point. Left
//                        out: enclosing marks (Me: the emoji keycap, enclosing circles) and the
//                        invisible ones (variation selectors such as the emoji selector U+FE0F,
//                        the combining grapheme joiner), so no emoji is a tag and no tag has an
//                        invisible twin ("design" and "design" + U+FE0F).
// Every engine has its own Unicode tables (Node, Hermes, Deno, the database's ICU or C library),
// so the rule never asks an engine what a letter or a mark is: it uses these lists, taken once
// from Node's data.

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const APP = join(ROOT, 'src/lib/tagRule.ts');
const EDGE = join(ROOT, 'supabase/functions/ai/tagRule.ts');
const MIGRATIONS = join(ROOT, 'supabase/migrations');

const BEGIN = 'tag chars: begin';
const END = 'tag chars: end';
const EDGE_HEADER =
  '// A copy of src/lib/tagRule.ts, made by `node scripts/tag-chars.mjs --copy`. Do not edit it\n' +
  '// here: edit that file and copy it again (npm test fails while the two differ).\n';

// ---------------------------------------------------------------- the lists

/** [first, last] code point ranges of the two classes, from this Node's Unicode data. */
function fromUnicode() {
  const letters = [];
  const marks = [];
  let openLetter = null;
  let openMark = null;
  const add = (list, open, cp) => {
    if (open && open[1] === cp - 1) {
      open[1] = cp;
      return open;
    }
    const range = [cp, cp];
    list.push(range);
    return range;
  };
  for (let cp = 0; cp <= 0x10ffff; cp += 1) {
    if (cp >= 0xd800 && cp <= 0xdfff) {
      openLetter = openMark = null;
      continue;
    }
    const s = String.fromCodePoint(cp);
    const keepsCase = s.toLowerCase() === s;
    openLetter = keepsCase && /^[\p{L}\p{N}]$/u.test(s) ? add(letters, openLetter, cp) : null;
    const mark = /^[\p{Mn}\p{Mc}]$/u.test(s) && !/^\p{Default_Ignorable_Code_Point}$/u.test(s);
    openMark = keepsCase && mark ? add(marks, openMark, cp) : null;
  }
  return { version: process.versions.unicode, letters, marks };
}

/** The lists as written in src/lib/tagRule.ts (or its copy). */
function fromTypeScript(text, file) {
  const block = between(text, file);
  const version = /TAG_UNICODE_VERSION = '([\d.]+)'/.exec(block)?.[1];
  const list = (name) => {
    const body = new RegExp(`${name}[^=]*= \\[([\\s\\S]*?)\\];`).exec(block)?.[1];
    if (!body) fail(`${file}: no ${name} in the block`);
    return [...body.matchAll(/\[0x([0-9a-f]+), 0x([0-9a-f]+)\]/g)].map((m) => [parseInt(m[1], 16), parseInt(m[2], 16)]);
  };
  return { version, letters: list('TAG_LETTERS_AND_DIGITS'), marks: list('TAG_MARKS') };
}

/** The lists as written in a migration's block: two functions returning bracket bodies. */
function fromSql(text, file) {
  const block = between(text, file);
  const version = /Unicode ([\d.]+)/.exec(block)?.[1];
  const list = (name) => {
    const fn = new RegExp(`function private\\.${name}\\(\\)[\\s\\S]*?\\$fn\\$([\\s\\S]*?)\\$fn\\$`).exec(block)?.[1];
    if (!fn) fail(`${file}: no private.${name}() in the block`);
    const body = [...fn.matchAll(/\$c\$([^$]*)\$c\$/g)].map((m) => m[1]).join('');
    const ranges = [];
    const esc = String.raw`\\u([0-9A-F]{4})|\\U([0-9A-F]{8})`;
    const item = new RegExp(`(?:${esc})(?:-(?:${esc}))?`, 'y');
    for (let at = 0; at < body.length; ) {
      item.lastIndex = at;
      const m = item.exec(body);
      if (!m) fail(`${file}: private.${name}() has an unexpected character at ${at}`);
      const first = parseInt(m[1] ?? m[2], 16);
      const last = m[3] ?? m[4] ? parseInt(m[3] ?? m[4], 16) : first;
      ranges.push([first, last]);
      at = item.lastIndex;
    }
    return ranges;
  };
  return { version, letters: list('tag_letters_and_digits'), marks: list('tag_marks') };
}

// ---------------------------------------------------------------- writing

const hex = (cp) => `0x${cp.toString(16)}`;

function typeScriptBlock({ version, letters, marks }) {
  const list = (ranges) => {
    const lines = [];
    for (let i = 0; i < ranges.length; i += 6) {
      lines.push(`  ${ranges.slice(i, i + 6).map(([a, b]) => `[${hex(a)}, ${hex(b)}]`).join(', ')},`);
    }
    return lines.join('\n');
  };
  return [
    `// ${BEGIN} (written by scripts/tag-chars.mjs --write; do not edit by hand)`,
    '/** The Unicode version the two lists were taken from (Node\'s data). */',
    `export const TAG_UNICODE_VERSION = '${version}';`,
    '/** Letters and digits (categories L and N) that toLowerCase() keeps: [first, last] code points. */',
    'export const TAG_LETTERS_AND_DIGITS: readonly (readonly [number, number])[] = [',
    list(letters),
    '];',
    '/** Visible combining marks (categories Mn and Mc, not default ignorable): [first, last] code points. */',
    'export const TAG_MARKS: readonly (readonly [number, number])[] = [',
    list(marks),
    '];',
    `// ${END}`,
  ].join('\n');
}

const sqlEscape = (cp) =>
  cp <= 0xffff ? `\\u${cp.toString(16).toUpperCase().padStart(4, '0')}` : `\\U${cp.toString(16).toUpperCase().padStart(8, '0')}`;

function sqlFunction(name, what, ranges) {
  const items = ranges.map(([a, b]) => (a === b ? sqlEscape(a) : `${sqlEscape(a)}-${sqlEscape(b)}`));
  const lines = [];
  for (let i = 0; i < items.length; i += 6) lines.push(items.slice(i, i + 6).join(''));
  return [
    `-- ${what}`,
    `create or replace function private.${name}()`,
    'returns text',
    'language sql',
    'immutable',
    'parallel safe',
    "set search_path = ''",
    'as $fn$',
    `  select ${lines.map((l) => `$c$${l}$c$`).join('\n      || ')};`,
    '$fn$;',
  ].join('\n');
}

function sqlBlock({ version, letters, marks }) {
  return [
    `-- ${BEGIN} (written by scripts/tag-chars.mjs --write; do not edit by hand)`,
    `-- The two lists of src/lib/tagRule.ts (Unicode ${version}) as the bodies of regular expression`,
    '-- brackets: \\uXXXX and \\UXXXXXXXX escapes, "-" between the ends of a range. Dollar quoted,',
    '-- so standard_conforming_strings does not matter.',
    sqlFunction('tag_letters_and_digits', 'Letters and digits (L, N) that toLowerCase() keeps.', letters),
    '',
    sqlFunction('tag_marks', 'Visible combining marks (Mn, Mc; no variation selectors, no enclosing marks).', marks),
    `-- ${END}`,
  ].join('\n');
}

// ---------------------------------------------------------------- files

function fail(message) {
  console.error(`tag-chars: ${message}`);
  process.exit(1);
}

function between(text, file) {
  const start = text.indexOf(BEGIN);
  const end = text.indexOf(END);
  if (start < 0 || end < start) fail(`${file}: no "${BEGIN}" ... "${END}" block`);
  return text.slice(start, end);
}

/** Replace the whole block, from the start of its first line to the end of its last line. */
function replaceBlock(text, block, file) {
  const begin = text.indexOf(BEGIN);
  const end = text.indexOf(END);
  if (begin < 0 || end < begin) fail(`${file}: no "${BEGIN}" ... "${END}" block`);
  const start = text.lastIndexOf('\n', begin) + 1;
  const endLine = text.indexOf('\n', end);
  return text.slice(0, start) + block + (endLine < 0 ? '' : text.slice(endLine));
}

/** The newest migration with a block: the one whose functions the database runs. */
function newestMigration() {
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .filter((f) => readFileSync(join(MIGRATIONS, f), 'utf8').includes(BEGIN));
  if (files.length === 0) fail('no migration holds the tag chars block');
  return join(MIGRATIONS, files[files.length - 1]);
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const count = (ranges) => ranges.reduce((n, [a, b]) => n + b - a + 1, 0);

function copy() {
  writeFileSync(EDGE, EDGE_HEADER + readFileSync(APP, 'utf8'));
}

function check() {
  const app = readFileSync(APP, 'utf8');
  const edge = readFileSync(EDGE, 'utf8');
  if (edge !== EDGE_HEADER + app) fail('supabase/functions/ai/tagRule.ts is not a copy of src/lib/tagRule.ts (run --copy)');
  const ts = fromTypeScript(app, 'src/lib/tagRule.ts');
  const migration = newestMigration();
  const sql = fromSql(readFileSync(migration, 'utf8'), migration);
  if (!same(ts, sql)) fail(`the lists in ${migration} differ from src/lib/tagRule.ts`);
  let note = '';
  if (process.versions.unicode === ts.version) {
    if (!same(ts, fromUnicode())) fail(`the lists differ from Node's Unicode ${ts.version} data`);
  } else {
    note = ` (Node has Unicode ${process.versions.unicode}, so the lists were not compared with its data)`;
  }
  console.log(
    `tag-chars: Unicode ${ts.version}, ${ts.letters.length} letter and digit ranges (${count(ts.letters)} characters), ` +
      `${ts.marks.length} mark ranges (${count(ts.marks)}); app, ai function and ${migration.slice(ROOT.length + 1)} agree${note}`,
  );
}

const args = process.argv.slice(2);
if (args[0] === '--write') {
  const file = args[1];
  if (!file) fail('--write needs the new migration file');
  const lists = fromUnicode();
  writeFileSync(APP, replaceBlock(readFileSync(APP, 'utf8'), typeScriptBlock(lists), APP));
  copy();
  writeFileSync(file, replaceBlock(readFileSync(file, 'utf8'), sqlBlock(lists), file));
  console.log(`tag-chars: wrote Unicode ${lists.version} lists (${lists.letters.length} + ${lists.marks.length} ranges)`);
} else if (args[0] === '--copy') {
  copy();
} else if (args[0] === '--check' || args.length === 0) {
  check();
} else {
  fail(`unknown argument ${args[0]}`);
}
