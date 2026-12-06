// Terms and Privacy Policy (not drawn in the frames). Routes outside the gate: app/terms.tsx,
// app/privacy.tsx. Signed out, onboarding or signed in, the page stays open.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useLegalPage(id)       id 'terms' | 'privacy'. { page (title, lastUpdated, intro paragraphs,
//                        sections of heading + blocks: a string is a paragraph, { list } a
//                        list; all from ./copy.ts), updated ("Last updated December 5,
//                        2026"), backLabel "Back", back() (to the screen below; opened by
//                        link: Sign in when signed out, the first-name step during
//                        onboarding, Network when signed in) }.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useSession } from '@/features/auth/session';
import { nav } from '@/lib/nav';

import { legalCopy, type LegalPage } from './copy';
import { legalBackFallback, legalPages, updatedLine, type LegalPageId } from './model';

export type LegalPageModel = {
  page: LegalPage;
  updated: string;
  backLabel: string;
  back: () => void;
};

export function useLegalPage(id: LegalPageId): LegalPageModel {
  const { status } = useSession();
  const page = legalPages[id];
  return {
    page,
    updated: updatedLine(page),
    backLabel: legalCopy.back,
    back: () => nav.back(legalBackFallback(status)),
  };
}
