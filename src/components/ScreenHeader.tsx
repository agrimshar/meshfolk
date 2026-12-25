import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { useFontScale, useTheme } from '@/theme';

import { IconButton } from './IconButton';
import { icons } from './icons';
import { Text } from './Text';
import { useLineHeight } from './useLineHeight';
import { useTitleFocus, type TitleFocus } from './useTitleFocus';

/**
 * The top row of a screen. `title` is the screen's one level 1 heading; it wraps, it is never cut.
 *
 * - `title`: a tab (Inbox, Network with nobody in it). The title in `screenTitle` at the left, 8px
 *   in; `right` at the end of the row.
 * - `back-title`: every screen under a tab or under Settings. Back in its glass circle, then the title
 *   8px beside it, level with it. The circle stands at the same place on every screen, however long
 *   the title: a second line goes under the first. At large text on a narrow phone the title goes
 *   under the circle, where its longest word has the whole width.
 * - `topbar`: Your profile. A plain chevron, and the title in bodyStrong in the middle.
 *
 * Back goes back, unless `onBack` says otherwise; `backLabel` says where to ("Back to Network").
 *
 * A screen reader starts at the title of the two with a Back when the person arrives (useTitleFocus
 * on a phone, <Screen> on the web). `titleFocus`: the screen moves it itself, for steps.
 */
export type ScreenHeaderProps =
  | { kind: 'title'; title: string; right?: ReactNode }
  | { kind: 'back-title'; title: string; titleVariant: 'title' | 'screenTitle'; backLabel: string; onBack?: () => void; titleFocus?: TitleFocus }
  | { kind: 'topbar'; title: string; onBack?: () => void };

export function ScreenHeader(props: ScreenHeaderProps): ReactNode {
  const { layout, space } = useTheme();
  const router = useRouter();
  const variant = props.kind === 'back-title' ? props.titleVariant : 'screenTitle';
  const line = useLineHeight(variant);
  const { width } = useWindowDimensions();
  const under = useFontScale() >= layout.largeText && width < layout.compactWidth;
  const passed = props.kind === 'back-title' ? props.titleFocus : undefined;
  const own = useTitleFocus('', Platform.OS !== 'web' && props.kind !== 'title' && !passed);

  if (props.kind === 'title') {
    return (
      <View style={[styles.row, styles.between, { marginTop: space[2], marginHorizontal: space[2] }]}>
        <Text variant="screenTitle" accessibilityRole="header" style={styles.shrink}>
          {props.title}
        </Text>
        {props.right}
      </View>
    );
  }

  const back = props.onBack ?? (() => router.back());

  if (props.kind === 'topbar') {
    return (
      <View style={styles.row}>
        <IconButton icon={icons.backChevron} variant="plain" accessibilityLabel="Back" onPress={back} />
        <Text variant="bodyStrong" align="center" accessibilityRole="header" {...own} style={styles.fill}>
          {props.title}
        </Text>
        <View style={{ width: space[12] }} />
      </View>
    );
  }

  return (
    <View style={under ? { gap: space[2] } : [styles.row, styles.top, { gap: space[2] }]}>
      <IconButton icon={icons.back} accessibilityLabel={props.backLabel} onPress={back} />
      <Text
        variant={variant}
        accessibilityRole="header"
        {...(passed ?? own)}
        // The first line stands level with the circle.
        style={[styles.shrink, under ? null : { paddingTop: Math.max(0, (layout.minTouch - line) / 2) }]}
      >
        {props.title}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  top: { alignItems: 'flex-start' },
  between: { justifyContent: 'space-between' },
  shrink: { flexShrink: 1 },
  fill: { flex: 1 },
});
