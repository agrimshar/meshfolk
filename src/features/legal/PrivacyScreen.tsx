import { useLegalPage } from './hooks';
import { LegalPageView } from './LegalPageView';

/**
 * Privacy Policy (not drawn in the frames). Route: app/privacy.tsx, outside the gate. Opened
 * by "Privacy Policy" on Sign in (01-Main) or by link. Words in ./copy.ts; layout in
 * ./LegalPageView.tsx.
 */
export function PrivacyScreen() {
  const m = useLegalPage('privacy');
  return <LegalPageView m={m} />;
}
