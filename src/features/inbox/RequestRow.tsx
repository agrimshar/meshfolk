import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Avatar, avatarSizes, Icon, icons, Text, Touchable } from '@/components';
import { useFontScale, useTheme } from '@/theme';

/**
 * One ask as a row, in "You asked", "You introduced" and Past requests: the face, who with whom,
 * the ask on two lines at most, and how it stands. With `onOpen` the row is a button with a
 * chevron; without it nothing opens and it reads as one line. `children`: the next steps, as
 * buttons of their own under the words, level with them (large text: from the edge, they need
 * the width).
 */
export type RequestRowProps = {
  face: number;
  title: string;
  ask: string;
  /** "Waiting. Closes Sunday.", "Closed". Null when the title says it. */
  line: string | null;
  accessibilityLabel: string;
  /** No line on top. */
  first: boolean;
  onOpen?: () => void;
  children?: ReactNode;
};

export function RequestRow({ face, title, ask, line, accessibilityLabel, first, onOpen, children }: RequestRowProps) {
  const theme = useTheme();
  const { space } = theme;
  const large = useFontScale() >= theme.layout.largeText;
  const words = (
    <>
      <Avatar face={face} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong">{title}</Text>
        <Text variant="bodySmall" color="onSurfaceVariant" numberOfLines={large ? 4 : 2}>
          {ask}
        </Text>
        {line ? (
          <Text variant="label" style={{ marginTop: space[1] }}>
            {line}
          </Text>
        ) : null}
      </View>
    </>
  );
  const shape = { flexDirection: 'row', gap: space[3], minHeight: space[12] } as const;
  return (
    <View style={{ paddingVertical: space[3], borderTopWidth: first ? 0 : theme.stroke.hairline, borderTopColor: theme.colors.outline }}>
      {onOpen ? (
        <Touchable feedback="row" accessibilityRole="button" accessibilityLabel={accessibilityLabel} onPress={onOpen} style={shape}>
          {words}
          <View style={{ alignSelf: 'center' }}>
            <Icon icon={icons.rowChevron} color="onSurfaceVariant" />
          </View>
        </Touchable>
      ) : (
        <View accessible accessibilityLabel={accessibilityLabel} style={shape}>
          {words}
        </View>
      )}
      {children ? (
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: space[2],
            marginTop: space[3],
            marginLeft: large ? 0 : avatarSizes.md + space[3],
          }}
        >
          {children}
        </View>
      ) : null}
    </View>
  );
}
