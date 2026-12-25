import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, ConfirmPopup } from '@/components';

import { defineSection } from '../types';

/** open=1: ink. open=danger: a destructive choice, with its error line. */
function ConfirmPopupSection() {
  const { open } = useLocalSearchParams<{ open?: string }>();
  const [shown, setShown] = useState(open === '1' ? 'ink' : open);
  const close = () => setShown(undefined);
  return (
    <View style={{ gap: 12, alignItems: 'flex-start' }}>
      <Button label="Open confirm" variant="tonal" onPress={() => setShown('ink')} />
      <Button label="Open a destructive one" variant="tonal" onPress={() => setShown('danger')} />
      <ConfirmPopup
        visible={shown === 'ink'}
        onClose={close}
        title="Ignore this introduction?"
        body="Agrim and Sam will only see that the request closed. This cannot be undone."
        confirmLabel="Ignore"
        cancelLabel="Keep it"
        onConfirm={close}
      />
      <ConfirmPopup
        visible={shown === 'danger'}
        onClose={close}
        title="Block Sam?"
        body="Sam leaves your network and can't reach you here. Sam isn't told."
        confirmLabel="Block"
        confirmVariant="danger"
        cancelLabel="Cancel"
        error="You're offline. Try again when you're back."
        onConfirm={close}
      />
    </View>
  );
}

export default defineSection({ title: 'ConfirmPopup', file: 'src/components/ConfirmPopup.tsx', status: 'built', order: 71, Component: ConfirmPopupSection });
