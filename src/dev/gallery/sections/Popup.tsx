import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { Button, Popup } from '@/components';

import { defineSection } from '../types';

function PopupSection() {
  const { open } = useLocalSearchParams<{ open?: string }>();
  const [visible, setVisible] = useState(open === '1');
  return (
    <>
      <Button label="Open popup" variant="tonal" onPress={() => setVisible(true)} />
      <Popup
        visible={visible}
        onClose={() => setVisible(false)}
        title="That code has expired"
        body="Codes change every minute. Ask them to open Meet again, then scan the new one."
        actions={<Button label="Scan again" block onPress={() => setVisible(false)} />}
      />
    </>
  );
}

export default defineSection({ title: 'Popup', file: 'src/components/Popup.tsx', status: 'built', order: 70, Component: PopupSection });
