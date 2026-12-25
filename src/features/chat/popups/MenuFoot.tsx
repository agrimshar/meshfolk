import { View } from 'react-native';

import { Button, StatusText } from '@/components';
import { useTheme } from '@/theme';

/** Under the items of a chat menu: what went wrong, if anything did, then "Cancel" as a text button. */
export function MenuFoot({ error = null, cancelLabel, onClose }: { error?: string | null; cancelLabel: string; onClose: () => void }) {
  const { space } = useTheme();
  return (
    <>
      {error ? (
        <StatusText tone="danger" align="center" style={{ marginTop: space[2] }}>
          {error}
        </StatusText>
      ) : null}
      <View style={{ marginTop: space[1] }}>
        <Button label={cancelLabel} variant="text" block onPress={onClose} />
      </View>
    </>
  );
}
