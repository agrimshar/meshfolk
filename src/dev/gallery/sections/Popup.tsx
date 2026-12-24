import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, ChipRow, Field, Popup, TagChip, Text } from '@/components';

import { defineSection } from '../types';

const LONG = Array.from({ length: 9 }, (_, i) => `${i + 1}. What you write here is seen by the person you ask, and by nobody else.`);

/** open=1: the frame's popup. open=form: a field and chips on the glass, with an error. open=tall: more than fits. */
function PopupSection() {
  const { open } = useLocalSearchParams<{ open?: string }>();
  const [shown, setShown] = useState(open === '1' ? 'plain' : open);
  const [text, setText] = useState('Airflow');
  const close = () => setShown(undefined);
  return (
    <View style={{ gap: 12, alignItems: 'flex-start' }}>
      <Button label="Open popup" variant="tonal" onPress={() => setShown('plain')} />
      <Button label="Open a form" variant="tonal" onPress={() => setShown('form')} />
      <Button label="Open a tall one" variant="tonal" onPress={() => setShown('tall')} />
      <Popup
        visible={shown === 'plain'}
        onClose={close}
        title="That code has expired"
        body="Codes change every minute. Ask them to open Meet again, then scan the new one."
        actions={<Button label="Scan again" block onPress={close} />}
      />
      <Popup
        visible={shown === 'form'}
        onClose={close}
        title="Add a tag"
        body="One or two words."
        error="You're offline. Try again when you're back."
        actions={<Button label="Add tag" block onPress={close} />}
      >
        <View style={{ gap: 12, marginBottom: 24 }}>
          <Field value={text} onChangeText={setText} accessibilityLabel="Tag" />
          <Field value={text} onChangeText={setText} variant="line" accessibilityLabel="Tag, line" />
          <ChipRow>
            <TagChip tag="data-pipelines" />
            <TagChip tag="feedback" />
          </ChipRow>
        </View>
      </Popup>
      <Popup
        visible={shown === 'tall'}
        onClose={close}
        title="More than fits"
        body="The middle scrolls. The buttons stay."
        actions={
          <>
            <Button label="Done" block onPress={close} />
            <Button label="Not now" variant="text" block onPress={close} />
          </>
        }
      >
        <View style={{ gap: 12, marginBottom: 24 }}>
          {LONG.map((line) => (
            <Text key={line} variant="body">
              {line}
            </Text>
          ))}
        </View>
      </Popup>
    </View>
  );
}

export default defineSection({ title: 'Popup', file: 'src/components/Popup.tsx', status: 'built', order: 70, Component: PopupSection });
