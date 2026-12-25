import { useState } from 'react';
import { View } from 'react-native';

import { Button, ChipRow, Popup, TagChip, Text, TieScene } from '@/components';
import { FirstNote } from '@/features/memory';
import { useTheme } from '@/theme';

import type { MeetPopup } from '../useMeetPopups';

/**
 * Connected (17, 55): on both phones, over any screen. The two of us tied (TieScene: my face and
 * hers, one thread, one knot, and the haptic and the chime with it), "You're connected with Priya",
 * her sentence, her tags (the ones I share filled) and "Say hello", which opens our chat. After an
 * introduced connection became met, the line "You've met in person. You're fully connected now."
 * takes the place of her sentence (F22).
 *
 * Under it, "Where did you meet?" for my own private line (FirstNote): closed until I press it, and
 * while I write the picture makes room for the keyboard. It comes back finished.
 *
 * She is looking at this screen: nothing about asks, other people or what my line says.
 */
export function ConnectedPopup({ popup, visible }: { popup: Extract<MeetPopup, { kind: 'connected' }>; visible: boolean }) {
  const theme = useTheme();
  const { person, tie, sayHello, close } = popup;
  const sentence = person.metLine ?? person.bio;
  const [writing, setWriting] = useState(false);

  return (
    <Popup
      visible={visible}
      onClose={close}
      dismissable={!sayHello.pending}
      title={person.title}
      titleSize="lg"
      entrance="celebrate"
      header={
        writing || !tie ? null : (
          // Room over the faces for the ink ticks of the knot.
          <TieScene {...tie} delay={theme.motion.durations.connectedDropDelay} style={{ marginTop: theme.space[4], marginBottom: theme.space[5] }} />
        )
      }
      error={sayHello.error}
      actions={<Button label={person.sayHelloLabel} block loading={sayHello.pending} onPress={sayHello.onPress} />}
    >
      <View style={{ marginBottom: theme.space[5] }}>
        {sentence ? (
          <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space['1.5'] }}>
            {sentence}
          </Text>
        ) : null}
        {person.tags.length > 0 ? (
          <ChipRow style={{ marginTop: theme.space[4] }}>
            {person.tags.map((t) => (
              <TagChip key={t.tag} tag={t.tag} tone={t.shared ? 'match' : 'default'} />
            ))}
          </ChipRow>
        ) : null}
        <View style={{ marginTop: theme.space[4] }}>
          <FirstNote contactId={person.contactId} name={person.firstName} onOpenChange={setWriting} />
        </View>
      </View>
    </Popup>
  );
}
