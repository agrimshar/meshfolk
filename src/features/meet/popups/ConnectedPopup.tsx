import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Button, ChipRow, Confetti, Popup, TagChip, Text } from '@/components';
import { FirstNote } from '@/features/memory';
import { useTheme } from '@/theme';

import type { MeetPopup } from '../useMeetPopups';

import { HighFive } from './HighFive';

/** A short window: her tags and my line fit above "Say hello" without scrolling. */
const SCENE_SHARE = 0.22;

/**
 * Connected (17, 55): on both phones, over any screen. The highfive scene, "You're connected with
 * Priya", her sentence, her tags (the ones I share filled) and "Say hello", which opens our chat.
 * The card springs in and the highfive drops in 80ms later with confetti behind it (F12; none
 * with Reduce Motion). After an introduced connection became met, the line "You've met in person.
 * You're fully connected now." takes the place of her sentence (F22).
 *
 * Under it, "Where did you meet?" for my own private line (FirstNote): closed until I press it, and
 * while I write the picture makes room for the keyboard.
 *
 * She is looking at this screen: nothing about asks, other people or what my line says.
 */
export function ConnectedPopup({ popup, visible }: { popup: Extract<MeetPopup, { kind: 'connected' }>; visible: boolean }) {
  const theme = useTheme();
  const { person, sayHello, close } = popup;
  const sentence = person.metLine ?? person.bio;
  const [writing, setWriting] = useState(false);
  const window = useWindowDimensions();
  const dropDelay = theme.motion.durations.connectedDropDelay;

  return (
    <Popup
      visible={visible}
      onClose={close}
      dismissable={!sayHello.pending}
      title={person.title}
      titleSize="lg"
      entrance="celebrate"
      header={
        writing ? null : (
          // The confetti bursts from behind the highfive (it is first; the highfive draws over it).
          <View style={{ marginTop: theme.space[2], marginBottom: theme.space[4] }}>
            <Confetti startDelay={dropDelay} />
            <HighFive height={Math.min(180, Math.round(window.height * SCENE_SHARE))} delay={dropDelay} style={{ zIndex: 1 }} />
          </View>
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
