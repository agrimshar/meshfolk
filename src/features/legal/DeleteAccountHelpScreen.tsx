import { useLegalPage } from './hooks';
import { LegalPageView } from './LegalPageView';

/** Delete your account, the page both stores ask for. Route: app/help/delete-account.tsx, outside the gate. Words in ./helpCopy.ts. */
export function DeleteAccountHelpScreen() {
  const m = useLegalPage('deleteAccount');
  return <LegalPageView m={m} />;
}
