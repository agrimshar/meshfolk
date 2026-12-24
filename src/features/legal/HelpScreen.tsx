import { useLegalPage } from './hooks';
import { LegalPageView } from './LegalPageView';

/**
 * Help and contact. Route: app/help/index.tsx, outside the gate. Opened from Sign in, from
 * Settings, from the not-found page, by link, and by the support address in both stores.
 */
export function HelpScreen() {
  const m = useLegalPage('help');
  return <LegalPageView m={m} scene="letter" />;
}
