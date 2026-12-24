import { ConfirmPopup } from '@/components';

import { useSignOutEverywhere } from '../accountHooks';
import { signOutEverywhereCopy as copy } from '../model';

/** Sign out everywhere, from Settings: a confirm, because it ends the other phones too. The gate then shows Sign in. */
export function SignOutEverywherePopup({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const m = useSignOutEverywhere();
  return (
    <ConfirmPopup
      visible={visible}
      onClose={onClose}
      title={copy.title}
      body={copy.body}
      confirmLabel={copy.confirm}
      cancelLabel={copy.cancel}
      loading={m.pending}
      error={m.error}
      onConfirm={m.confirm}
    />
  );
}
