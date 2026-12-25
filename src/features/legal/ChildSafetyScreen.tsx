import { useLegalPage } from './hooks';
import { LegalPageView } from './LegalPageView';

/** Child safety, the page Google Play asks for. Route: app/help/child-safety.tsx, outside the gate. Words in ./helpCopy.ts. */
export function ChildSafetyScreen() {
  const m = useLegalPage('childSafety');
  return <LegalPageView m={m} />;
}
