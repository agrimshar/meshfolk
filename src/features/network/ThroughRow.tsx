import { Keyboard, View } from 'react-native';

import { Text } from '@/components';
import { useTheme } from '@/theme';

import { AskButton } from './AskButton';
import type { AskTarget, ThroughRowVM } from './hooks';
import { MayKnow } from './MayKnow';

/** The threads of two rows start this far apart. */
const STAGGER_MS = 80;

/**
 * Sam on a thread to somebody covered, "Sam may know someone who can help", "Ask Sam": the app in one
 * picture. Who they are stays with Sam: never a name, a face or a tag. `filled`: the one filled button
 * among the results; the other asks are tonal.
 */
export function ThroughRow({
  row,
  index,
  filled,
  onAsk,
  onAsked,
}: {
  row: ThroughRowVM;
  index: number;
  filled: boolean;
  onAsk: (target: AskTarget) => void;
  onAsked: (requestId: string) => void;
}) {
  const { colors, space, stroke } = useTheme();
  return (
    <View
      style={{
        paddingVertical: space[4],
        borderTopWidth: index === 0 ? 0 : stroke.hairline,
        borderTopColor: colors.outline,
      }}
    >
      <MayKnow id={row.mutual.id} face={row.mutual.face} covered={row.covered} delay={index * STAGGER_MS} />
      <Text variant="bodyStrong" style={{ marginTop: space[2], marginBottom: space[3] }}>
        {row.title}
      </Text>
      <AskButton
        mutual={row.mutual}
        quiet={!filled}
        onAsk={() => {
          Keyboard.dismiss();
          onAsk(row.askTarget);
        }}
        onAsked={(requestId) => {
          Keyboard.dismiss();
          onAsked(requestId);
        }}
      />
    </View>
  );
}
