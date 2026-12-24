import { View } from 'react-native';

import { ConfirmPopup, heading, Text } from '@/components';
import { useTheme } from '@/theme';

import { useDeleteAccount } from '../accountHooks';
import { deleteAccountCopy as copy } from '../model';

/**
 * Delete account, from Settings and from the screen of a suspended account. What goes and what stays,
 * so nobody finds out afterwards, then "Delete account" (danger) and "Keep my account". It needs the
 * server; a failure shows its line and nothing was deleted.
 */
export function DeleteAccountPopup({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { space } = useTheme();
  const m = useDeleteAccount({ onClose });
  return (
    <ConfirmPopup
      visible={visible}
      onClose={onClose}
      title={copy.title}
      body={copy.body}
      confirmLabel={copy.confirm}
      confirmVariant="danger"
      cancelLabel={copy.cancel}
      loading={m.pending}
      error={m.error}
      onConfirm={m.confirm}
    >
      <View style={{ gap: space[4], marginBottom: space[5] }}>
        <Items title={copy.goesTitle} items={copy.goes} />
        <Items title={copy.staysTitle} items={copy.stays} />
      </View>
    </ConfirmPopup>
  );
}

function Items({ title, items }: { title: string; items: readonly string[] }) {
  const { space } = useTheme();
  return (
    <View style={{ gap: space[1.5] }}>
      <Text variant="bodyStrong" {...heading(3)}>
        {title}
      </Text>
      {items.map((item) => (
        <Text key={item} variant="bodySmall" color="onSurfaceVariant">
          {item}
        </Text>
      ))}
    </View>
  );
}
