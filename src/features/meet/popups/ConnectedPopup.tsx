import { useState } from 'react';
import { View } from 'react-native';

import { Button, ChipRow, Confetti, Popup, TagChip, Text } from '@/components';
import { useTheme } from '@/theme';

import type { ConnectedVM } from '../hooks';

import { HighFive } from './HighFive';

/**
 * Connected (17, 55): over Meet, on both phones. The highfive scene, "You're connected with
 * Priya", her sentence, her tags (the ones I share filled), and "Say hello", which opens our
 * chat (the hook closes the popup first). Fix F12: the card springs in, the highfive drops in
 * 80ms later with confetti behind it (none with Reduce Motion). Fix F22: after an introduced
 * connection became met, the line "You've met in person. You're fully connected now." takes
 * the place of her sentence.
 */
export type ConnectedPopupProps = {
  /** useMeet().connected; null closes the popup. */
  connected: ConnectedVM | null;
  onClose: () => void;
  onSayHello: () => void;
  sayHelloPending: boolean;
  sayHelloError: string | null;
  /** False while Meet is not the screen on top, or while another popup leaves (MeetScreen's usePopupSwitch). @default true */
  showing?: boolean;
};

/** Connected.html spacing with no token: 8px above the scene, 6px above the sentence, 20px above the button. */
const SCENE_TOP = 8;
const SENTENCE_TOP = 6;
const BEFORE_ACTIONS = 20;

export function ConnectedPopup({
  connected,
  onClose,
  onSayHello,
  sayHelloPending,
  sayHelloError,
  showing = true,
}: ConnectedPopupProps) {
  const theme = useTheme();
  // Keep the last person while the popup plays its exit (the hook clears it on close).
  const [shown, setShown] = useState<ConnectedVM | null>(connected);
  if (connected && connected !== shown) setShown(connected);
  const vm = connected ?? shown;
  if (!vm) return null;
  const sentence = vm.metLine ?? vm.bio;

  return (
    <Popup
      visible={connected !== null && showing}
      onClose={onClose}
      dismissable={!sayHelloPending}
      title={vm.title}
      titleSize="lg"
      entrance="celebrate"
      header={
        // The confetti bursts from behind the highfive (it is first; the highfive draws over it).
        <View style={{ marginTop: SCENE_TOP, marginBottom: theme.space[4] }}>
          <Confetti key={`confetti-${vm.contactId}`} startDelay={theme.motion.durations.connectedDropDelay} />
          <HighFive key={vm.contactId} delay={theme.motion.durations.connectedDropDelay} style={{ zIndex: 1 }} />
        </View>
      }
      actions={
        <>
          <Button label={vm.sayHelloLabel} block loading={sayHelloPending} onPress={onSayHello} />
          {sayHelloError ? (
            <Text variant="caption" color="error" align="center" accessibilityRole="alert">
              {sayHelloError}
            </Text>
          ) : null}
        </>
      }
    >
      <View style={{ marginBottom: BEFORE_ACTIONS }}>
        {sentence ? (
          <Text variant="body" color="onSurfaceVariant" style={{ marginTop: SENTENCE_TOP }}>
            {sentence}
          </Text>
        ) : null}
        {vm.tags.length > 0 ? (
          <ChipRow style={{ marginTop: theme.space[4] }}>
            {vm.tags.map((t) => (
              <TagChip key={t.tag} tag={t.tag} tone={t.shared ? 'match' : 'default'} />
            ))}
          </ChipRow>
        ) : null}
      </View>
    </Popup>
  );
}
