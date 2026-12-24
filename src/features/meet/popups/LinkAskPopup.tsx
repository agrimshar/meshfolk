import { useEffect, useRef } from 'react';
import { View } from 'react-native';

import { Avatar, Button, ButtonRow, Popup, Text } from '@/components';
import { PopupKeysProvider } from '@/components/popupKeys';
import { useFontScale, useTheme } from '@/theme';

import { ASK_SETTLE_MS } from '../askModel';
import type { MeetPopup } from '../useMeetPopups';

/**
 * "Nora scanned your code": over any screen of the code's owner. Her face, her name and when.
 * "Connect" connects us both (then the celebration takes this popup's place); "Not now" is a no
 * that she is never told about; X and a tap beside it keep the question for later. Several people
 * take turns: "2 more after this". No is on the left and tonal, yes on the right, as on every card
 * that asks. "Report Nora" stands under them, quiet: her name is all I see of her, and this is the
 * only place that shows it.
 *
 * It comes by itself, maybe under a finger or in the middle of a sentence, so its buttons wait
 * ASK_SETTLE_MS, and Enter never presses Connect unless the button itself has the focus (a
 * registry of its own keeps the button away from the popup's Enter).
 */
export function LinkAskPopup({ popup, visible }: { popup: Extract<MeetPopup, { kind: 'ask' }>; visible: boolean }) {
  const theme = useTheme();
  const { ask, pending, error, answer, later, report } = popup;
  const settled = useSettled(visible, ask.id);
  /** On a small phone the words must be in view over the buttons. */
  const largeText = useFontScale() > theme.layout.largeText;
  const press = (then: () => void) => () => {
    if (settled.current) then();
  };
  return (
    <Popup
      visible={visible}
      onClose={later}
      dismissable={pending === null}
      title={ask.title}
      header={<Avatar face={ask.face} size={largeText ? 'chain' : 'xl'} style={{ alignSelf: 'center', marginTop: theme.space[2], marginBottom: theme.space[4] }} />}
      error={error}
      actions={
        <PopupKeysProvider value={null}>
          <ButtonRow>
            <Button
              label={ask.declineLabel}
              variant="tonal"
              block
              loading={pending === 'no'}
              disabled={pending === 'yes'}
              onPress={press(() => answer(false))}
              style={{ flex: 1 }}
            />
            <Button
              label={ask.acceptLabel}
              block
              loading={pending === 'yes'}
              disabled={pending === 'no'}
              onPress={press(() => answer(true))}
              style={{ flex: 1 }}
            />
          </ButtonRow>
          <Button label={ask.reportLabel} variant="text" size="sm" disabled={pending !== null} onPress={press(report)} style={{ alignSelf: 'center' }} />
        </PopupKeysProvider>
      }
    >
      <View style={{ marginTop: theme.space[2], marginBottom: theme.space[6], gap: theme.space[1] }}>
        <Text variant="body" color="onSurfaceVariant">
          {ask.when}. {ask.body}
        </Text>
        {ask.more ? (
          <Text variant="caption" color="onSurfaceVariant">
            {ask.more}
          </Text>
        ) : null}
      </View>
    </Popup>
  );
}

/** False for a moment after the question appears. */
function useSettled(visible: boolean, id: string) {
  const settled = useRef(false);
  useEffect(() => {
    settled.current = false;
    if (!visible) return undefined;
    const timer = setTimeout(() => {
      settled.current = true;
    }, ASK_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [visible, id]);
  return settled;
}
