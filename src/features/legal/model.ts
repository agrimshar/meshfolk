// The pages that anyone may read: Terms, Privacy Policy and help. The pure decisions. No React here.
import type { SessionStatus } from '@/features/auth/session';
import { routes } from '@/lib/routes';

import { legalCopy, privacyPage, termsPage, type LegalPage } from './copy';
import { childSafetyPage, deleteAccountPage, helpPage, rulesPage } from './helpCopy';

export type LegalPageId = 'terms' | 'privacy' | 'help' | 'rules' | 'childSafety' | 'deleteAccount';

export const legalPages: Record<LegalPageId, LegalPage> = {
  terms: termsPage,
  privacy: privacyPage,
  help: helpPage,
  rules: rulesPage,
  childSafety: childSafetyPage,
  deleteAccount: deleteAccountPage,
};

export const legalRoutes: Record<LegalPageId, string> = {
  terms: routes.terms,
  privacy: routes.privacy,
  help: routes.help,
  rules: routes.rules,
  childSafety: routes.childSafety,
  deleteAccount: routes.deleteAccountHelp,
};

/** The page at an address without parameters ("/help/rules"), or null. */
export function legalPageAt(path: string): LegalPageId | null {
  return (Object.keys(legalRoutes) as LegalPageId[]).find((id) => legalRoutes[id] === path) ?? null;
}

/** The rows at the foot of a page: where a reader goes next. */
export const furtherPages: Record<LegalPageId, readonly LegalPageId[]> = {
  terms: ['rules', 'privacy', 'help'],
  privacy: ['deleteAccount', 'terms', 'help'],
  help: ['deleteAccount', 'rules', 'childSafety', 'privacy', 'terms'],
  rules: ['childSafety', 'help'],
  childSafety: ['rules', 'help'],
  deleteAccount: ['privacy', 'help'],
};

/** From here on nobody finds a section by scrolling. */
const LONG_PAGE = 10;

/** The headings of a long page, in order, for "On this page". Null on a short one. */
export function contentsOf(page: LegalPage): string[] | null {
  return page.sections.length < LONG_PAGE ? null : page.sections.map((section) => section.heading);
}

/** "Last updated December 5, 2026", or null for a page without a date. */
export function updatedLine(page: LegalPage): string | null {
  return page.lastUpdated ? `${legalCopy.updatedLabel} ${page.lastUpdated}` : null;
}

/**
 * Where Back goes when the page has nothing below it (opened by link, or reloaded on web):
 * Sign in when signed out, the first-name step during onboarding, Network when signed in.
 * With history, Back pops it instead (nav.back).
 */
export function legalBackFallback(status: SessionStatus): string {
  if (status === 'signedOut') return routes.signIn;
  if (status === 'needsOnboarding') return routes.name;
  if (status === 'suspended') return '/';
  return routes.network;
}

/**
 * The button on "Delete your account": straight to Settings, or Sign in first and Settings after
 * it. None while the person is still signing up: Settings opens only with a finished account.
 */
export function deleteAccountStep(status: SessionStatus): { label: string; signInFirst: boolean } | null {
  if (status === 'ready') return { label: 'Open Settings', signInFirst: false };
  if (status === 'signedOut') return { label: 'Sign in to delete it', signInFirst: true };
  return null;
}
