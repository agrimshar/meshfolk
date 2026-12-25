import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Button, ButtonRow, Popup, SignScene, StatusText } from '@/components';
import { useFontScale, useTheme } from '@/theme';

import type { BumpModel } from '../useBump';

/** The card at its widest: two phones side by side, read from a step away. */
const WIDEST = 280;
/** Its share of a short window: the picture, the number and both buttons must all be in view. */
const SHARE = 0.4;

/**
 * After a bump, on both phones: one picture and one number, large. "Same picture" on both connects
 * them; "Different", X or 30 seconds end it, also after my own yes. No name before both have said
 * yes: the other phone may belong to somebody else in the room.
 */
export function BumpSignPopup({ sign: current }: { sign: BumpModel['sign'] }) {
  const theme = useTheme();
  const window = useWindowDimensions();
  const fontScale = useFontScale();
  // Keep the picture while the popup leaves.
  const [last, setLast] = useState(current);
  if (current && current !== last) setLast(current);
  const sign = current ?? last;
  if (!sign) return null;
  const inside = Math.min(window.width, theme.layout.phoneColumn) - 2 * (theme.space[4] + theme.space[6]);
  // Large words and buttons need more of the window: then the picture is smaller, and still whole.
  const share = SHARE / (1 + Math.max(0, fontScale - 1) * SHARE);
  const width = Math.round(Math.min(WIDEST, inside, window.height * share));

  return (
    <Popup
      visible={current !== null}
      onClose={sign.different.onPress}
      title={sign.title}
      actions={
        <ButtonRow fit>
          <Button label={sign.different.label} variant="tonal" block onPress={sign.different.onPress} style={{ flexGrow: 1, flexShrink: 1 }} />
          <Button label={sign.same.label} block loading={sign.same.pending} onPress={sign.same.onPress} style={{ flexGrow: 1, flexShrink: 1 }} />
        </ButtonRow>
      }
    >
      <View style={{ marginTop: theme.space[4], marginBottom: theme.space[4], gap: theme.space[3] }}>
        <SignScene scene={sign.scene} number={sign.number} label={sign.spoken} width={width} />
        <StatusText variant="bodySmall" align="center">
          {sign.note}
        </StatusText>
      </View>
    </Popup>
  );
}
