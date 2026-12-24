import { useRef } from 'react';
import { View, type ViewInstance } from 'react-native';
import Animated, { interpolate, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import { avatarSizes, Button, Field, JoinedFaces, Popup } from '@/components';
import { IntroducedFaces } from '@/features/inbox/moment/IntroducedFaces';
import { useFontScale, useReducedMotion, useTheme } from '@/theme';

import type { Thankable } from '../madeModel';
import { useThank } from '../useThanks';

/** The paper of my words, once it is folded, against the field it was. */
const FOLDED = 0.16;

/**
 * "Thank Sam": who he introduced me to, the message, ready to send or to change, where it goes, and
 * the way out: "Not now" from the next step on Network (`ask_now: true`), "Cancel" from the menu of
 * the group chat. Sent, the words fold up and go to Sam in the picture, and the popup closes; with
 * Reduce Motion it closes at once. Mount it only while it is open (usePopupSwitch), with the same
 * `thanks` until it has left.
 */
export function ThankPopup({ visible, thanks, onClose }: { visible: boolean; thanks: Thankable; onClose: () => void }) {
  const { layout, motion, space } = useTheme();
  const largeText = useFontScale() >= layout.largeText;
  const reduced = useReducedMotion();
  const { introducer, other } = thanks;
  const picture = useRef<ViewInstance>(null);
  const field = useRef<ViewInstance>(null);
  const way = useSharedValue({ x: 0, y: 0 });
  const gone = useSharedValue(0);

  // From the middle of the field to the middle of Sam's face: over the two, or beside mine.
  const leaves = (arrived: () => void) => {
    const [from, to] = [field.current, picture.current];
    if (reduced || !from || !to) return arrived();
    from.measureInWindow((x, y, width, height) =>
      to.measureInWindow((px, py, pwidth) => {
        const face = other ? { x: pwidth / 2, y: avatarSizes.md / 2 } : { x: pwidth - avatarSizes.lg / 2, y: avatarSizes.lg / 2 };
        way.set({ x: px + face.x - (x + width / 2), y: py + face.y - (y + height / 2) });
        gone.set(withTiming(1, { duration: motion.durations.progress, easing: motion.easings.emphasized }, () => scheduleOnRN(arrived)));
      }),
    );
  };
  const m = useThank(thanks, onClose, leaves);
  const busy = m.sending || m.sent;
  const me = { face: m.myFace, name: 'You' };

  const folding = useAnimatedStyle(() => {
    const t = gone.get();
    const { x, y } = way.get();
    return {
      opacity: interpolate(t, [0, 0.9, 1], [1, 1, 0]),
      transform: [{ translateX: x * t }, { translateY: y * t }, { scale: interpolate(t, [0, 0.5, 1], [1, FOLDED, FOLDED]) }],
    };
  });

  return (
    <Popup
      visible={visible}
      onClose={onClose}
      title={m.copy.thank}
      body={m.copy.body}
      error={m.error}
      dismissable={!busy}
      header={
        <View style={{ alignItems: 'center', marginTop: space[2], marginBottom: space[5] }}>
          <View ref={picture} collapsable={false}>
            {other ? (
              <IntroducedFaces
                first={me}
                second={{ face: other.avatar, name: other.first_name }}
                by={introducer.avatar}
                seed={thanks.conversation_id}
              />
            ) : (
              <JoinedFaces first={me} second={{ face: introducer.avatar, name: introducer.first_name }} seed={thanks.conversation_id} names />
            )}
          </View>
        </View>
      }
      actions={
        <>
          <Button label={largeText ? m.copy.sendShort : m.copy.send} accessibilityLabel={m.copy.send} block loading={m.sending} disabled={!m.canSend} onPress={m.send} />
          <Button label={thanks.ask_now ? m.copy.notNow : m.copy.cancel} variant="text" block disabled={busy} onPress={m.notNow} />
        </>
      }
    >
      <Animated.View ref={field} style={[{ marginBottom: space[6] }, folding]}>
        <Field
          variant="line"
          value={m.text}
          onChangeText={m.setText}
          accessibilityLabel={m.copy.fieldLabel}
          maxLength={m.maxLength}
          multiline
          rows={3}
        />
      </Animated.View>
    </Popup>
  );
}
