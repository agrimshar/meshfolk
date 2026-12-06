// Terms and Privacy Policy: the pure decisions. No React here.
import type { SessionStatus } from '@/features/auth/session';
import { routes } from '@/lib/routes';

import { legalCopy, privacyPage, termsPage, type LegalPage } from './copy';

export type LegalPageId = 'terms' | 'privacy';

export const legalPages: Record<LegalPageId, LegalPage> = { terms: termsPage, privacy: privacyPage };

/** "Last updated December 5, 2026". */
export function updatedLine(page: LegalPage): string {
  return `${legalCopy.updatedLabel} ${page.lastUpdated}`;
}

/**
 * Where Back goes when the page has nothing below it (opened by link, or reloaded on web):
 * Sign in when signed out, the first-name step during onboarding, Network when signed in.
 * With history, Back pops it instead (nav.back).
 */
export function legalBackFallback(status: SessionStatus): string {
  if (status === 'signedOut') return routes.signIn;
  if (status === 'needsOnboarding') return routes.name;
  return routes.network;
}
