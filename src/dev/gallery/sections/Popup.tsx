import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, ChipRow, Field, icons, MenuItem, Popup, TagChip, Text, usePopupSwitch } from '@/components';

import { defineSection } from '../types';

const LONG = Array.from({ length: 9 }, (_, i) => `${i + 1}. What you write here is seen by the person you ask, and by nobody else.`);

/** A menu that goes on to a confirm: one popup hands the page behind to the next, and it stays dim. */
function MenuThenConfirm({ start }: { start: boolean }) {
  const [open, setOpen] = useState<'menu' | 'block' | null>(start ? 'menu' : null);
  const { mounted, visible } = usePopupSwitch(open);
  const close = () => setOpen(null);
  return (
    <>
      <Button label="Open a menu" variant="tonal" onPress={() => setOpen('menu')} />
      {mounted === 'menu' ? (
        <Popup visible={visible} onClose={close} title="Sam">
          <View style={{ marginTop: 12 }}>
            <MenuItem first icon={icons.mute} label="Mute" sub="No notifications from this chat." onPress={close} />
            <MenuItem icon={icons.viewProfile} label="View Sam's profile" onPress={close} />
            <MenuItem icon={icons.report} label="Report Sam" sub="Only the meshfolk team sees a report." onPress={close} />
            <MenuItem danger icon={icons.block} label="Block Sam" sub="Sam leaves your network and can't reach you." onPress={() => setOpen('block')} />
          </View>
          <View style={{ marginTop: 4 }}>
            <Button label="Cancel" variant="text" block onPress={close} />
          </View>
        </Popup>
      ) : null}
      {mounted === 'block' ? (
        <Popup visible={visible} onClose={close} title="Block Sam?" body="Sam leaves your network and can't reach you." actions={<Button label="Block" variant="danger" block onPress={close} />} />
      ) : null}
    </>
  );
}

/** open=1: the frame's popup. open=form: a field and chips on the glass, with an error. open=tall: more than fits. open=menu: a menu, nothing pinned. */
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
      <MenuThenConfirm start={open === 'menu'} />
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
