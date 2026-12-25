import { describe, expect, it } from 'vitest';

import { signInCopy } from '@/features/auth/model';
import { routes } from '@/lib/routes';

import { legalCopy, privacyPage, termsPage, type LegalBlock, type LegalPage } from './copy';
import { contentsOf, deleteAccountStep, furtherPages, legalBackFallback, legalPageAt, legalPages, legalRoutes, updatedLine, type LegalPageId } from './model';
import { owner } from './owner';

/** CLAUDE.md, Rules: never in copy the frames do not supply. And "vouch": people introduce. Matched anywhere, any case. */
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
  'vouch',
];

const ids = Object.keys(legalPages) as LegalPageId[];

/** Every string a page shows, with where it sits, for the failure message. */
function strings(page: LegalPage): { at: string; text: string }[] {
  const ofBlock = (at: string, block: LegalBlock) => {
    if (typeof block === 'string') return [{ at, text: block }];
    if ('action' in block) return [];
    const items = 'steps' in block ? block.steps : block.list;
    return items.map((text, i) => ({ at: `${at}[${i}]`, text }));
  };
  return [
    { at: 'title', text: page.title },
    ...(page.lastUpdated === undefined ? [] : [{ at: 'lastUpdated', text: page.lastUpdated }]),
    ...page.intro.flatMap((block, i) => ofBlock(`intro[${i}]`, block)),
    ...page.sections.flatMap((section, s) => [
      { at: `sections[${s}].heading`, text: section.heading },
      ...section.blocks.flatMap((block, b) => ofBlock(`sections[${s}].blocks[${b}]`, block)),
    ]),
  ];
}

const actionsOf = (page: LegalPage) =>
  [...page.intro, ...page.sections.flatMap((s) => s.blocks)].flatMap((b) => (typeof b !== 'string' && 'action' in b ? [b.action] : []));

describe.each(ids)('%s copy', (id) => {
  const page = legalPages[id];
  const all = [...strings(page), ...Object.values(legalCopy).map((text) => ({ at: 'legalCopy', text }))];

  it('has no banned word', () => {
    const hits = all.flatMap(({ at, text }) =>
      BANNED.filter((word) => text.toLowerCase().includes(word)).map((word) => `${at}: "${word}"`),
    );
    expect(hits).toEqual([]);
  });

  it('has no em dash, en dash or exclamation mark', () => {
    const hits = all.filter(({ text }) => /[–—!]/.test(text)).map(({ at }) => at);
    expect(hits).toEqual([]);
  });

  it('has no empty part', () => {
    expect(page.intro.length).toBeGreaterThan(0);
    expect(page.sections.length).toBeGreaterThan(0);
    for (const section of page.sections) {
      expect(section.blocks.length, section.heading).toBeGreaterThan(0);
      for (const block of section.blocks) {
        if (typeof block === 'string' || 'action' in block) continue;
        expect(('steps' in block ? block.steps : block.list).length, section.heading).toBeGreaterThan(0);
      }
    }
    const blank = all.filter(({ text }) => text.trim() === '' || text !== text.trim()).map(({ at }) => at);
    expect(blank).toEqual([]);
  });

  it('has each heading once', () => {
    const headings = page.sections.map((s) => s.heading);
    expect(new Set(headings).size).toBe(headings.length);
  });

  it('has at most one filled button', () => {
    expect(actionsOf(page).length).toBeLessThanOrEqual(1);
  });

  it('leads on to other pages, never to itself', () => {
    expect(furtherPages[id].length).toBeGreaterThan(0);
    expect(furtherPages[id]).not.toContain(id);
  });
});

describe('legal pages', () => {
  it('are titled with the link words of Sign in (01-Main)', () => {
    expect(termsPage.title).toBe(signInCopy.legal.terms);
    expect(privacyPage.title).toBe(signInCopy.legal.privacy);
  });

  it('show the date under the title, except Help', () => {
    expect(updatedLine(termsPage)).toBe(`Last updated ${termsPage.lastUpdated}`);
    expect(updatedLine(legalPages.help)).toBeNull();
  });

  it('name the operator and an address to write to where a reader needs them', () => {
    const text = (id: LegalPageId) => strings(legalPages[id]).map((s) => s.text).join(' ');
    for (const id of ['terms', 'privacy', 'childSafety'] as const) expect(text(id)).toContain(owner.operator);
    for (const id of ['terms', 'privacy', 'help', 'rules', 'deleteAccount'] as const) expect(text(id)).toContain(owner.helpEmail);
    expect(text('childSafety')).toContain(owner.childSafetyEmail);
  });

  it('have one route each', () => {
    expect(new Set(Object.values(legalRoutes)).size).toBe(ids.length);
  });

  it('are found by their address, for the reader without JavaScript', () => {
    for (const id of ids) expect(legalPageAt(legalRoutes[id])).toBe(id);
    expect(legalPageAt('/settings')).toBeNull();
    expect(legalPageAt('/help/nowhere')).toBeNull();
  });

  it('list their sections when they are long: Terms and Privacy Policy', () => {
    expect(ids.filter((id) => contentsOf(legalPages[id]))).toEqual(['terms', 'privacy']);
    expect(contentsOf(privacyPage)).toEqual(privacyPage.sections.map((s) => s.heading));
  });

  it('Back without history: Sign in when signed out, onboarding, else Network', () => {
    expect(legalBackFallback('signedOut')).toBe(routes.signIn);
    expect(legalBackFallback('needsOnboarding')).toBe(routes.name);
    expect(legalBackFallback('ready')).toBe(routes.network);
  });

  it('Delete your account: Settings when signed in, Sign in first when not, nothing while signing up', () => {
    expect(deleteAccountStep('ready')).toEqual({ label: 'Open Settings', signInFirst: false });
    expect(deleteAccountStep('signedOut')).toEqual({ label: 'Sign in to delete it', signInFirst: true });
    expect(deleteAccountStep('needsOnboarding')).toBeNull();
  });
});
