import { Keyboard, useWindowDimensions, View } from 'react-native';

import { Avatar, Text } from '@/components';
import { useFontScale, useTheme } from '@/theme';

import { AskButton } from './AskButton';
import type { AskTarget, ThroughRowVM } from './hooks';

/**
 * "Sam", "2 people can help", "Ask Sam": the app in three lines, so the count is the largest thing
 * among the results. Who they are stays with Sam: never a name, a face or a tag. Only the first ask
 * is filled (`quiet` for the others).
 */
export function ThroughRow({
  row,
  first,
  onAsk,
  onAsked,
}: {
  row: ThroughRowVM;
  first: boolean;
  onAsk: (target: AskTarget) => void;
  onAsked: (requestId: string) => void;
}) {
  const { colors, layout, space, stroke } = useTheme();
  const large = useFontScale() >= layout.largeText;
  // On a narrow phone the count needs a few px more to stay on one line.
  const narrow = useWindowDimensions().width < layout.compactWidth;
  return (
    <View
      style={{
        flexDirection: large ? 'column' : 'row',
        gap: narrow ? space[2] : space[3],
        paddingVertical: space[4],
        borderTopWidth: first ? 0 : stroke.hairline,
        borderTopColor: colors.outline,
      }}
    >
      <Avatar face={row.mutual.face} size={narrow ? 'bloomSm' : 'md'} />
      <View style={{ flex: large ? undefined : 1, minWidth: 0, gap: space[3] }}>
        <View accessible accessibilityLabel={row.accessibilityLabel}>
          <Text variant="bodyStrong">{row.title}</Text>
          <Text variant="popupTitle">{row.subtitle}</Text>
        </View>
        <AskButton
          mutual={row.mutual}
          where="search"
          quiet={!first}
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
    </View>
  );
}
