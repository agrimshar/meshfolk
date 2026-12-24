import { useLegalPage } from './hooks';
import { LegalPageView } from './LegalPageView';

/** Community rules. Route: app/help/rules.tsx, outside the gate. Words in ./helpCopy.ts. */
export function RulesScreen() {
  const m = useLegalPage('rules');
  return <LegalPageView m={m} />;
}
