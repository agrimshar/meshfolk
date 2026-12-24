// Terms, Privacy Policy and the help pages (not drawn in the frames). Routes outside the gate:
// app/terms.tsx, app/privacy.tsx, app/help/*. Signed out, onboarding or signed in, the page stays
// open.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useLegalPage(id)       id of ./model.ts ('terms', 'privacy', 'help', 'rules', 'childSafety',
//                        'deleteAccount'). { page (title, intro and sections of blocks, all from
//                        ./copy.ts and ./helpCopy.ts), updated ("Last updated December 5, 2026",
//                        null on a page without a date), contents ({ label, headings } on a long
//                        page, null on a short one), backLabel "Back", back() (to the screen
//                        below; opened by link: Sign in when signed out, the first-name step
//                        during onboarding, Network when signed in), action(kind) (the page's one
//                        filled button: { label, press }, or null when there is nothing to
//                        offer: the owner has not filled in the address, or the person is still
//                        signing up), further ([{ label, open }], the rows at the foot), support
//                        (Help only: the row that copies the last errors, with what it says about
//                        itself; `details` once it could not copy: show them) }.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useState } from 'react';
import { Linking } from 'react-native';

import { useToast } from '@/components';
import { returnToStore } from '@/features/auth/returnTo';
import { useSession } from '@/features/auth/session';
import { nav, routes } from '@/lib/nav';
import { supportDetails } from '@/lib/report';
import { copyText } from '@/shell/copyText';

import { legalCopy, type LegalAction, type LegalPage } from './copy';
import { supportCopy } from './helpCopy';
import { contentsOf, deleteAccountStep, furtherPages, legalBackFallback, legalPages, legalRoutes, updatedLine, type LegalPageId } from './model';
import { isFilledIn, owner } from './owner';

export type LegalPageModel = {
  page: LegalPage;
  updated: string | null;
  contents: { label: string; headings: string[] } | null;
  backLabel: string;
  back: () => void;
  action: (kind: LegalAction) => { label: string; press: () => void } | null;
  further: { label: string; open: () => void }[];
  support: { label: string; about: string; press: () => void; details: string | null } | null;
};

function writeTo(address: string) {
  if (!isFilledIn(address)) return null;
  // Without a mail app nothing opens; the address stands in the text above the button.
  return { label: 'Write to us', press: () => void Linking.openURL(`mailto:${address}`).catch(() => undefined) };
}

export function useLegalPage(id: LegalPageId): LegalPageModel {
  const { status } = useSession();
  const toast = useToast();
  const [details, setDetails] = useState<string | null>(null);
  const page = legalPages[id];
  const headings = contentsOf(page);
  return {
    page,
    updated: updatedLine(page),
    contents: headings && { label: legalCopy.contents, headings },
    backLabel: legalCopy.back,
    back: () => nav.back(legalBackFallback(status)),
    action: (kind) => {
      if (kind === 'write') return writeTo(owner.helpEmail);
      if (kind === 'writeChildSafety') return writeTo(owner.childSafetyEmail);
      const step = deleteAccountStep(status);
      if (!step) return null;
      return {
        label: step.label,
        press: () => {
          if (!step.signInFirst) return nav.push(routes.settings);
          // The gate lands on Settings after the sign-in, as it does for a link.
          returnToStore.set(routes.settings);
          nav.push(routes.signIn);
        },
      };
    },
    further: furtherPages[id].map((next) => ({ label: legalPages[next].title, open: () => nav.push(legalRoutes[next]) })),
    support:
      id === 'help'
        ? {
            label: supportCopy.label,
            about: supportCopy.about,
            press: () => {
              const text = supportDetails();
              void copyText(text).then((done) => (done ? toast.show(supportCopy.copied) : setDetails(text)));
            },
            details,
          }
        : null,
  };
}
