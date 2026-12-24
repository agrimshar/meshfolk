import { useRouter } from 'expo-router';
import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme';

import { IconButton } from './IconButton';
import { icons } from './icons';
import { Text } from './Text';
import type { TitleFocus } from './useTitleFocus';

/**
 * The top row of a screen. One `kind` per pattern in the frames; pick the one the
 * screen's HTML shows. Back defaults to `router.back()` from expo-router. The title is the
 * screen's first heading; it wraps, it is never cut.
 *
 * - `title` (Inbox.html, NetworkEmpty.html .mf-profile-head): a row, space-between,
 *   centred vertically, margin 8px top and 8px left/right. Left: `title` as
 *   <Text variant="screenTitle"> (.mf-screen-title, 26/32 serif). Right: `right`
 *   (Network empty: the 32px avatar button to Your profile, see SearchBar's avatar spec).
 * - `back-title` (People.html, PastRequests.html): a row, 8px gap, centred. A glass
 *   IconButton with icons.back and `backLabel` ("Back to Network", "Back to Inbox"),
 *   then `title` as <Text variant={titleVariant}>: People uses 'title' (28/34),
 *   Past requests uses 'screenTitle' (26/32). `titleFocus`: useTitleFocus(), for one step of several.
 * - `back-step` (OnbName.html, OnbBio.html, OnbTags.html): space-between. A glass
 *   IconButton icons.back "Back"; right: `step` ("Step 1 of 3") as
 *   <Text variant="label" color="onSurfaceVariant">.
 * - `back-more` (PersonSheet.html .mf-profile-head): space-between. Glass IconButton
 *   icons.back "Back"; glass IconButton icons.more "More" calling `onMore`.
 * - `topbar` (Tags.html .mf-topbar): three columns 48px | 1fr | 48px. Plain IconButton
 *   icons.backChevron "Back"; `title` centred as <Text variant="bodyStrong">
 *   (.mf-topbar__title); an empty 48px cell.
 * - `back-plain` (IntroProfile.html): a plain IconButton icons.backChevron "Back", left.
 * - `close-camera` (Scan.html, CameraOff.html): a glass IconButton icons.close
 *   "Close camera" calling `onClose`.
 *
 * Used by: 02-04 onboarding, 08 All people, 09 Network empty, 11/12 Connection profile,
 * 14 Your profile, 16 Scan, 21-32 Inbox, 27/34 Introduced contact, 46 Past requests,
 * 47/48 camera.
 */
export type ScreenHeaderProps =
  | { kind: 'title'; title: string; right?: ReactNode }
  | { kind: 'back-title'; title: string; titleVariant: 'title' | 'screenTitle'; backLabel: string; onBack?: () => void; titleFocus?: TitleFocus }
  | { kind: 'back-step'; step: string; onBack?: () => void }
  | { kind: 'back-more'; onMore: () => void; onBack?: () => void }
  | { kind: 'topbar'; title: string; onBack?: () => void }
  | { kind: 'back-plain'; onBack?: () => void }
  | { kind: 'close-camera'; onClose: () => void };

export function ScreenHeader(props: ScreenHeaderProps): ReactNode {
  const theme = useTheme();
  const router = useRouter();
  const back = 'onBack' in props && props.onBack ? props.onBack : () => router.back();

  switch (props.kind) {
    case 'title':
      return (
        <View style={[styles.row, styles.between, { marginTop: theme.space[2], marginHorizontal: theme.space[2] }]}>
          <Text variant="screenTitle" accessibilityRole="header" style={styles.shrink}>
            {props.title}
          </Text>
          {props.right}
        </View>
      );
    case 'back-title':
      return (
        <View style={[styles.row, { gap: theme.space[2] }]}>
          <IconButton icon={icons.back} accessibilityLabel={props.backLabel} onPress={back} />
          <Text variant={props.titleVariant} accessibilityRole="header" {...props.titleFocus} style={styles.shrink}>
            {props.title}
          </Text>
        </View>
      );
    case 'back-step':
      return (
        <View style={[styles.row, styles.between]}>
          <IconButton icon={icons.back} accessibilityLabel="Back" onPress={back} />
          <Text variant="label" color="onSurfaceVariant" tabular>
            {props.step}
          </Text>
        </View>
      );
    case 'back-more':
      return (
        <View style={[styles.row, styles.between]}>
          <IconButton icon={icons.back} accessibilityLabel="Back" onPress={back} />
          <IconButton icon={icons.more} accessibilityLabel="More" onPress={props.onMore} />
        </View>
      );
    case 'topbar':
      return (
        <View style={styles.row}>
          <IconButton icon={icons.backChevron} variant="plain" accessibilityLabel="Back" onPress={back} />
          <Text variant="bodyStrong" align="center" accessibilityRole="header" style={styles.fill}>
            {props.title}
          </Text>
          <View style={{ width: theme.space[12] }} />
        </View>
      );
    case 'back-plain':
      return (
        <View style={styles.row}>
          <IconButton icon={icons.backChevron} variant="plain" accessibilityLabel="Back" onPress={back} />
        </View>
      );
    case 'close-camera':
      return (
        <View style={styles.row}>
          <IconButton icon={icons.close} accessibilityLabel="Close camera" onPress={props.onClose} />
        </View>
      );
  }
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center' },
  between: { justifyContent: 'space-between' },
  shrink: { flexShrink: 1 },
  fill: { flex: 1 },
});
