import type { ReactNode } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme';

import { CardGround } from './ground';
import { heading } from './heading';
import { Text } from './Text';

/**
 * A group of <ListRow>s on one flat card, as on a settings screen: a title above, rows with
 * hairlines between them, a line of help below.
 *
 * - `title`: <Text variant="bodyStrong">, a header, 8px in from the card (where <SectionLabel> stands) and 8px above it. Two
 *   or three words: "Notifications". Leave it out when the group needs no name.
 * - Card: `surfaceContainer`, `radius.lg`, no border (design: no card borders).
 * - `footer`: <Text variant="caption" color="onSurfaceVariant">, 16px in, 8px below. What a
 *   setting does, in one sentence, when its row cannot say it.
 *
 * Rows draw their own hairline on top; the card cuts the first one off. So a row may come and
 * go, or sit in a component of its own, and the lines stay right. 24px between sections is the
 * screen's (`gap: space[6]`). Not inside a Card or a popup: the fill is the same.
 *
 * @example
 * <ListSection title="Notifications" footer="A lock screen never shows a name.">
 *   <ListRow icon={icons.message} label="Messages" on={m.on} onChange={m.set} />
 *   <ListRow icon={icons.mute} label="Take a break" sub="Pause all of these for a while" onPress={openBreak} />
 * </ListSection>
 */
export type ListSectionProps = {
  title?: string;
  footer?: string;
  children: ReactNode;
};

export function ListSection({ title, footer, children }: ListSectionProps) {
  const { colors, radius, space, stroke } = useTheme();
  return (
    <View role="group" aria-label={title}>
      {title ? (
        <Text variant="bodyStrong" {...heading(2)} style={{ marginHorizontal: space[2], marginBottom: space[2] }}>
          {title}
        </Text>
      ) : null}
      <View style={{ borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surfaceContainer }}>
        <View style={{ marginTop: -stroke.hairline }}>
          <CardGround>{children}</CardGround>
        </View>
      </View>
      {footer ? (
        <Text variant="caption" color="onSurfaceVariant" style={{ marginHorizontal: space[4], marginTop: space[2] }}>
          {footer}
        </Text>
      ) : null}
    </View>
  );
}
