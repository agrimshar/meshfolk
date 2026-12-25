import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const src = path.resolve(__dirname, '..');

/** Words that claim more than was recorded, that belong to a feed, or that say how something ended (docs/product.md, CLAUDE.md). */
const BANNED = /\b(verified|trusted|secure|proves|friends?|followers?|profile|declined|rejected|expired|vouch\w*|streaks?|matchmak\w*)\b|\w!(?=\s|$)/i;

/** The frames' own lines stay as drawn. */
const DRAWN = [/\bYour profile\b/, /^View …('s)? profile$/, /^That code has expired$/, /^Hi …, great to meet you!$/];

/** The texts of a file: "…" stands for what a template fills in. */
function texts(file: string): string[] {
  const found: string[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isStringLiteralLike(node)) found.push(node.text);
    else if (ts.isTemplateExpression(node)) found.push([node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join('…'));
    else if (ts.isJsxText(node)) found.push(node.text.trim());
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true));
  // A key, a path or a class name is no copy: that has a space in it, or is one word with a capital.
  return found.filter((text) => /\S \S/.test(text) || /^[A-Z][a-z]+[.!]?$/.test(text));
}

describe('what the app says', () => {
  const files = readdirSync(src, { recursive: true, encoding: 'utf8' }).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|^dev\//.test(f));
  const said = files.flatMap((file) => texts(path.join(src, file)).map((text) => ({ file, text })));

  it('uses no banned word and no exclamation mark, but in the lines that the frames draw', () => {
    expect(said.length).toBeGreaterThan(1000); // it does read the copy
    expect(said.filter(({ text }) => BANNED.test(text) && !DRAWN.some((line) => line.test(text)))).toEqual([]);
  });

  it('still says every drawn line, so none of them excuses a new one', () => {
    for (const line of DRAWN) expect(said.some(({ text }) => line.test(text)), String(line)).toBe(true);
  });
});
