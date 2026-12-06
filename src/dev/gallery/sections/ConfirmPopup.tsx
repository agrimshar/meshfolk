import { useState } from 'react';

import { Button, ConfirmPopup } from '@/components';

import { defineSection } from '../types';

function ConfirmPopupSection() {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <Button label="Open confirm" variant="tonal" onPress={() => setVisible(true)} />
      <ConfirmPopup
        visible={visible}
        onClose={() => setVisible(false)}
        title="Ignore this introduction?"
        body="Agrim and Sam will only see that the request closed. This cannot be undone."
        confirmLabel="Ignore"
        cancelLabel="Keep it"
        onConfirm={() => setVisible(false)}
      />
    </>
  );
}

export default defineSection({ title: 'ConfirmPopup', file: 'src/components/ConfirmPopup.tsx', status: 'built', order: 71, Component: ConfirmPopupSection });
