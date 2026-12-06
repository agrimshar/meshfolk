import { useLegalPage } from './hooks';
import { LegalPageView } from './LegalPageView';

/**
 * Terms (not drawn in the frames). Route: app/terms.tsx, outside the gate. Opened by "Terms"
 * on Sign in (01-Main) or by link. Words in ./copy.ts; layout in ./LegalPageView.tsx.
 */
export function TermsScreen() {
  const m = useLegalPage('terms');
  return <LegalPageView m={m} />;
}
