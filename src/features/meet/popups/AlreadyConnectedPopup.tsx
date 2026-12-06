import { useState } from 'react';
import { View } from 'react-native';

import { Avatar, Button, Popup, Text } from '@/components';
import { useTheme } from '@/theme';

import type { AlreadyVM } from '../model';

/**
 * Already connected (fix F22): over Meet, on the scanner's phone, after a scan of someone I am
 * already connected with. Their face (72px), "You're already connected with Priya", a filled
 * "Message" (opens our chat; the hook closes the popup first) and a text "View profile"
 * (closes, then opens their page). One light haptic when it opens (connected.ts); no sound, no
 * confetti. Spacing follows Connected: 8px above the face, 16px under it, 20px before the
 * buttons.
 */
export type AlreadyConnectedPopupProps = {
  /** useMeet().already; null closes the popup. */
  already: AlreadyVM | null;
  visible: boolean;
  onClose: () => void;
  onMessage: () => void;
  messagePending: boolean;
  messageError: string | null;
  onViewProfile: () => void;
};

const FACE_TOP = 8;
const BEFORE_ACTIONS = 20;

export function AlreadyConnectedPopup({
  already,
  visible,
  onClose,
  onMessage,
  messagePending,
  messageError,
  onViewProfile,
}: AlreadyConnectedPopupProps) {
  const theme = useTheme();
  // Keep the last person while the popup plays its exit (the hook clears it on close).
  const [shown, setShown] = useState<AlreadyVM | null>(already);
  if (already && already !== shown) setShown(already);
  const vm = already ?? shown;
  if (!vm) return null;

  return (
    <Popup
      visible={visible && already !== null}
      onClose={onClose}
      dismissable={!messagePending}
      title={vm.title}
      header={<Avatar face={vm.face} size="lg" style={{ alignSelf: 'center', marginTop: FACE_TOP, marginBottom: theme.space[4] }} />}
      actions={
        <>
          <Button label={vm.messageLabel} block loading={messagePending} onPress={onMessage} />
          <Button
            label={vm.viewProfileLabel}
            accessibilityLabel={vm.viewProfileAccessibilityLabel}
            variant="text"
            block
            onPress={onViewProfile}
          />
          {messageError ? (
            <Text variant="caption" color="error" align="center" accessibilityRole="alert">
              {messageError}
            </Text>
          ) : null}
        </>
      }
    >
      <View style={{ height: BEFORE_ACTIONS }} />
    </Popup>
  );
}
