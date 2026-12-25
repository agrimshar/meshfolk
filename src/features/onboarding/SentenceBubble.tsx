import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { Avatar, useQuietFill } from '@/components';
import { useFontScale, useTheme } from '@/theme';

const TAIL = 14;
/** On a shorter window the words need the room. */
const ROOM_FOR_FACE = 700;

/**
 * The field as something the person's own monster says: the face, and under it `children` (a
 * Field) with a tail pointing up at it. The face leaves on a short window and with large text.
 *
 * The field keeps its place in the tree either way: a phone's keyboard makes the window short
 * while the person types, and a field that is mounted again loses the focus and the words.
 */
export function SentenceBubble({ face, children }: { face: number; children: ReactNode }) {
  const theme = useTheme();
  const fill = theme.colors[useQuietFill()];
  const { height } = useWindowDimensions();
  const scale = useFontScale();
  const room = height >= ROOM_FOR_FACE && scale < theme.layout.largeText;
  return (
    <View>
      {room ? <Avatar face={face} style={{ marginBottom: theme.space[3] }} /> : null}
      <View>
        {room ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: -TAIL / 2,
              left: theme.space[6] - TAIL / 2,
              width: TAIL,
              height: TAIL,
              borderRadius: 3,
              backgroundColor: fill,
              transform: [{ rotate: '45deg' }],
            }}
          />
        ) : null}
        {children}
      </View>
    </View>
  );
}
