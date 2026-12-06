import { describe, expect, it } from 'vitest';

import { signInCopy } from '@/features/auth/model';
import { routes } from '@/lib/routes';

import { legalCopy, privacyPage, termsPage, type LegalPage } from './copy';
import { legalBackFallback, updatedLine } from './model';

/** CLAUDE.md, Rules: never in copy the frames do not supply. Matched anywhere, any case. */
const BANNED = [
  'verified',
  'trusted',
  'secure',
  'proves',
  'friends',
  'followers',
  'profile',
  'declined',
  'rejected',
  'expired',
];

const pages: [string, LegalPage][] = [
  ['Terms', termsPage],
  ['Privacy Policy', privacyPage],
];

/** Every string a page shows, with where it sits, for the failure message. */
function strings(page: LegalPage): { at: string; text: string }[] {
  const out = [
    { at: 'title', text: page.title },
    { at: 'lastUpdated', text: page.lastUpdated },
    ...page.intro.map((text, i) => ({ at: `intro[${i}]`, text })),
  ];
  page.sections.forEach((section, s) => {
    out.push({ at: `sections[${s}].heading`, text: section.heading });
    section.blocks.forEach((block, b) => {
      if (typeof block === 'string') out.push({ at: `sections[${s}].blocks[${b}]`, text: block });
      else block.list.forEach((item, i) => out.push({ at: `sections[${s}].blocks[${b}].list[${i}]`, text: item }));
    });
  });
  return out;
}

describe.each(pages)('%s copy', (_name, page) => {
  const all = [...strings(page), ...Object.values(legalCopy).map((text) => ({ at: 'legalCopy', text }))];

  it('has no banned word', () => {
    const hits = all.flatMap(({ at, text }) =>
      BANNED.filter((word) => text.toLowerCase().includes(word)).map((word) => `${at}: "${word}"`),
    );
    expect(hits).toEqual([]);
  });

  it('has no em dash or en dash', () => {
    const hits = all.filter(({ text }) => /[–—]/.test(text)).map(({ at }) => at);
    expect(hits).toEqual([]);
  });

  it('has no empty part', () => {
    expect(page.intro.length).toBeGreaterThan(0);
    expect(page.sections.length).toBeGreaterThan(0);
    for (const section of page.sections) {
      expect(section.blocks.length, section.heading).toBeGreaterThan(0);
      for (const block of section.blocks) {
        if (typeof block !== 'string') expect(block.list.length, section.heading).toBeGreaterThan(0);
      }
    }
    const blank = all.filter(({ text }) => text.trim() === '' || text !== text.trim()).map(({ at }) => at);
    expect(blank).toEqual([]);
  });

  it('has each heading once', () => {
    const headings = page.sections.map((s) => s.heading);
    expect(new Set(headings).size).toBe(headings.length);
  });
});

describe('legal pages', () => {
  it('are titled with the link words of Sign in (01-Main)', () => {
    expect(termsPage.title).toBe(signInCopy.legal.terms);
    expect(privacyPage.title).toBe(signInCopy.legal.privacy);
  });

  it('show the date under the title', () => {
    expect(updatedLine(termsPage)).toBe(`Last updated ${termsPage.lastUpdated}`);
  });

  it('Back without history: Sign in when signed out, onboarding, else Network', () => {
    expect(legalBackFallback('signedOut')).toBe(routes.signIn);
    expect(legalBackFallback('needsOnboarding')).toBe(routes.name);
    expect(legalBackFallback('ready')).toBe(routes.network);
  });
});
