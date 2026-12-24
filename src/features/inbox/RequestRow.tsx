import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Avatar, avatarSizes, CoveredFace, Icon, icons, Text, Touchable } from '@/components';
import { useFontScale, useTheme } from '@/theme';

/**
 * One ask or introduction as a row, everywhere in Requests and in Past requests: the face (or the two
 * of an introduction, in the room of one, so the words of every row start on one line), who with
 * whom, the ask on two lines at most, and how it stands, never cut. With `onOpen` the row is a button with
 * a chevron; without it nothing opens and it reads as one line. `children`: the next steps, as
 * buttons of their own under the words, level with them.
 *
 * Large text (`layout.largeText` on): the face stands above the words, and the buttons start at the
 * edge. Beside a face "introduced" would break in the middle on a small phone.
 */
export type RequestRowProps = {
  /** Two for an introduction; none for people who have no face for me any more. */
  face: number | readonly number[];
  title: string;
  /** Null where it is not shown: a row that opens into its card, two people nobody asked to introduce. */
  ask: string | null;
  /** "Answer by Thursday", "Waiting. Closes Sunday.", "Closed". Null when the title says it. */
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
    <View style={[{ flex: 1, minWidth: 0 }, large ? { gap: space[2] } : { flexDirection: 'row', gap: space[3] }]}>
      <Faces faces={typeof face === 'number' ? [face] : face} />
      <View style={large ? null : { flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong">{title}</Text>
        {ask ? (
          <Text variant="bodySmall" color="onSurfaceVariant" numberOfLines={large ? 4 : 2}>
            {ask}
          </Text>
        ) : null}
        {line ? (
          <Text variant="label" style={{ marginTop: space[1] }}>
            {line}
          </Text>
        ) : null}
      </View>
    </View>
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

/** Two are small and stand in the room of one, the second a little over the first. */
function Faces({ faces: [first, second] }: { faces: readonly number[] }) {
  if (first === undefined) return <CoveredFace size="md" />;
  if (second === undefined) return <Avatar face={first} />;
  const size = avatarSizes.md;
  return (
    <View style={{ width: size, height: size }}>
      <Avatar face={first} size="xs" halo="stack" />
      <Avatar face={second} size="xs" halo="stack" style={{ position: 'absolute', right: 0, bottom: 0 }} />
    </View>
  );
}
