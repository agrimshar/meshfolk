import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Figure, Popup, Text } from '@/components';
import { FirstNote } from '@/features/memory';

import { defineSection } from '../types';
import { Sample } from '../ui';

/**
 * open=1: inside a popup like Connected, to look at with a keyboard up. contact=<id>: a real
 * contact of the person signed in; without one, saving is refused, which shows the error.
 */
function FirstNoteSection() {
  const { open, contact = '00000000-0000-4000-8000-000000000000' } = useLocalSearchParams<{ open?: string; contact?: string }>();
  const [shown, setShown] = useState(open === '1');
  const [writing, setWriting] = useState(false);
  const close = () => setShown(false);
  return (
    <View style={{ gap: 24, alignItems: 'flex-start' }}>
      <Sample label="Closed until tapped">
        <FirstNote contactId={contact} name="Priya" />
      </Sample>
      <Button label="Open in a popup" variant="tonal" onPress={() => setShown(true)} />
      <Popup
        visible={shown}
        onClose={close}
        title="You're connected with Priya"
        titleSize="lg"
        header={writing ? undefined : <Figure scene="highfive" height={150} />}
        actions={<Button label="Say hello" block onPress={close} />}
      >
        <View style={{ marginTop: 6, marginBottom: 20, gap: 16 }}>
          {writing ? null : (
            <Text variant="body" color="onSurfaceVariant">
              I invest in early climate companies.
            </Text>
          )}
          <FirstNote contactId={contact} name="Priya" onOpenChange={setWriting} />
        </View>
      </Popup>
    </View>
  );
}

export default defineSection({ title: 'FirstNote', file: 'src/features/memory/FirstNote.tsx', status: 'built', order: 35, Component: FirstNoteSection });
