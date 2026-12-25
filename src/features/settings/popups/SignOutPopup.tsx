import { ConfirmPopup } from '@/components';

import { useSignOut } from '../accountHooks';
import { signOutCopy as copy } from '../model';

/** Sign out, from Settings, while something I wrote or answered is not sent yet: signing out deletes it. */
export function SignOutPopup({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const m = useSignOut();
  return (
    <ConfirmPopup
      visible={visible}
      onClose={onClose}
      title={copy.title}
      body={copy.body}
      confirmLabel={copy.confirm}
      cancelLabel={copy.cancel}
      loading={m.pending}
      onConfirm={m.signOut}
    />
  );
}
