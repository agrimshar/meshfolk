import { ActivityIndicator, View } from 'react-native';

import { Button, IntroChain, Popup, StatusPill, Text } from '@/components';
import { useTheme } from '@/theme';

import { useRequestPopup } from '../hooks';

/**
 * The request popup (fixes F25; no frame, no detail screen: design decision 1 stands). One
 * of my own requests, opened from its row in "Your requests" or Past requests, or from the
 * outlined "Asked" pill (search result, Connection profile).
 *
 * View: the you, Sam, "?" chain (IntroChain), "You asked Sam" (title lg), the whole ask
 * (body, on-surface, 6px under the title like the Ask popup), the StatusPill 16px under it
 * and 24px above the actions; then "Cancel request" (Button dangerText, only while
 * Waiting) and "Close" (Button text). No filled button, so Enter does nothing.
 *
 * Confirm, in the same popup: "Cancel this request?" / "Sam will only see that it closed."
 * / "Cancel request" (Button ink, as every confirm that takes something away: Block, Leave,
 * Delete account; never pressed by Enter, no haptic) / "Keep it" (back to the view). While
 * the cancel is in flight: a spinner on it, and the scrim, back and Escape do not close. A
 * failure shows its line (role alert) above the buttons.
 *
 * No close button: "Close" and "Keep it" are the ways out, and the scrim, Android back
 * and Escape close it too. Web keyboard: each step change puts focus back on the card
 * (Popup focusKey), so Tab then reaches the new step's buttons in order.
 */
export type RequestPopupProps = {
  visible: boolean;
  requestId: string;
  onClose: () => void;
};

/** 6px between the title and the ask, as in the Ask popup (AskSheet.html). No token. */
const BODY_TOP = 6;

export function RequestPopup({ visible, requestId, onClose }: RequestPopupProps) {
  const theme = useTheme();
  const m = useRequestPopup({ requestId, onClose });

  if (m.step === 'confirm') {
    return (
      <Popup
        visible={visible}
        onClose={onClose}
        title={m.copy.confirmTitle}
        body={m.copy.confirmBody}
        showClose={false}
        dismissable={!m.cancelling}
        focusKey="confirm"
        actions={
          <>
            <Button
              label={m.copy.confirm}
              variant="ink"
              block
              loading={m.cancelling}
              onPress={m.confirmCancel}
            />
            <Button label={m.copy.keep} variant="text" block disabled={m.cancelling} onPress={m.keep} />
          </>
        }
      >
        {m.error ? (
          <Text
            variant="caption"
            color="error"
            align="center"
            accessibilityRole="alert"
            style={{ marginTop: -theme.space[3], marginBottom: theme.space[4] }}
          >
            {m.error}
          </Text>
        ) : null}
      </Popup>
    );
  }

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.title}
      titleSize="lg"
      header={m.ready ? <IntroChain {...m.chain} /> : undefined}
      showClose={false}
      focusKey="view"
      actions={
        <>
          {m.canCancel ? <Button label={m.copy.cancel} variant="dangerText" block onPress={m.startCancel} /> : null}
          <Button label={m.copy.close} variant="text" block onPress={onClose} />
        </>
      }
    >
      {m.ready ? (
        <View style={{ marginTop: BODY_TOP, marginBottom: theme.space[6], gap: theme.space[4] }}>
          <Text variant="body">{m.ask}</Text>
          <StatusPill status={m.status} />
        </View>
      ) : (
        <View style={{ alignItems: 'center', paddingVertical: theme.space[6] }}>
          <ActivityIndicator color={theme.colors.onSurfaceVariant} accessibilityLabel="Loading" />
        </View>
      )}
    </Popup>
  );
}
