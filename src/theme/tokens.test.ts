import { describe, expect, it } from 'vitest';

import { colorTokens, fontScaleTokens, spaceTokens, typeTokens, type TextVariant } from './tokens.extended';
import * as generated from './tokens.generated';

/** Largest first. */
const serif: TextVariant[] = ['stat', 'hero', 'screenTitle', 'popupTitle'];
const sans: TextVariant[] = ['sectionHead', 'heading', 'body', 'label', 'caption'];
const atCap = (v: TextVariant) => typeTokens[v].fontSize * fontScaleTokens[v];

describe('type', () => {
  it('the serif ladder is 40, 34, 28, 24', () => {
    expect(serif.map((v) => typeTokens[v].fontSize)).toEqual([40, 34, 28, 24]);
    const used = Object.values(typeTokens).filter((t) => t.family === 'serif');
    expect(new Set(used.map((t) => t.fontSize))).toEqual(new Set([40, 34, 28, 24]));
  });
  it('older names are steps of the ladder', () => {
    expect(typeTokens.numeral).toBe(typeTokens.stat);
    expect(typeTokens.display).toBe(typeTokens.hero);
    expect(typeTokens.title).toBe(typeTokens.screenTitle);
    expect(typeTokens.profileName).toBe(typeTokens.screenTitle);
    expect(typeTokens.wordmark).toBe(typeTokens.popupTitle);
  });
  it('text people read doubles; no head is ever smaller than the text under it', () => {
    for (const v of ['body', 'bodyStrong', 'bodySmall', 'emptyBody', 'menuSub', 'label', 'caption', 'captionStrong'] as const) {
      expect(fontScaleTokens[v]).toBe(2);
    }
    const sizes = [...serif, ...sans].map(atCap);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });
  it('a line is always taller than its letters', () => {
    for (const t of Object.values(typeTokens)) expect(t.lineHeight).toBeGreaterThanOrEqual(t.fontSize);
  });
});

describe('the merge over the generated tokens', () => {
  it('keeps every generated colour name and adds the same names to both schemes', () => {
    for (const scheme of ['light', 'dark'] as const) {
      for (const name of Object.keys(generated.colorTokens[scheme])) expect(colorTokens[scheme]).toHaveProperty(name);
    }
    expect(Object.keys(colorTokens.light).sort()).toEqual(Object.keys(colorTokens.dark).sort());
  });
  it('spacing is named by its 4px step', () => {
    for (const [step, px] of Object.entries(spaceTokens)) expect(px).toBe(Number(step) * 4);
  });
});
