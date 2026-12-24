import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type ColorToken, type TextVariant, type Tone } from '@/theme';

import { Icon, type LucideIcon } from './Icon';
import { icons } from './icons';
import { Text } from './Text';
import { useAnnounce } from './useAnnounce';
import { useLineHeight } from './useLineHeight';

export type StatusTextProps = {
  /** The words. Nothing is drawn or said while they are empty, so an error can be passed as it is: `{save.error}`. */
  children: string | null | undefined | false;
  /** quiet: a hint or progress ("Tidying…"). A tone brings its colour and an icon. @default 'quiet' */
  tone?: 'quiet' | Tone;
  /** In place of the tone's icon: an exclamation mark for danger and caution, a check for positive. `null` for none. */
  icon?: LucideIcon | null;
  /** @default 'caption' */
  variant?: TextVariant;
  /** Only on a fill of its own (Banner). Otherwise the tone gives the colour. */
  color?: ColorToken;
  align?: 'left' | 'center';
  /** Interrupts the screen reader. @default true for danger */
  urgent?: boolean;
  /** Said and not drawn: "Loading", or a change the eye sees another way. Keep it mounted with no words until there are some. */
  spokenOnly?: boolean;
  /** Layout only: margins, flex. */
  style?: StyleProp<ViewStyle>;
};

const toneIcon: Record<Tone, LucideIcon | null> = {
  danger: icons.notSent,
  caution: icons.notSent,
  positive: icons.accepted,
  info: null,
};

/**
 * A line that says what just happened: an error, a warning, progress. The one way to show one,
 * because it is also said aloud when it appears and when its words change: through the system on
 * iOS and Android (useAnnounce), and by a live region on the web (role alert for `danger`, else
 * status). Field, Banner, Toast, Popup and ScreenState use it.
 *
 * An icon on the first line and the words, which wrap: the colour never says it alone. Write it
 * as a sentence, with the way out in it: "You're offline. Try again when you're back."
 *
 * @example <StatusText tone="danger">{remove.error}</StatusText>
 * @example <StatusText spokenOnly>{sent ? 'Sent' : null}</StatusText>
 */
export function StatusText({
  children,
  tone = 'quiet',
  icon,
  variant = 'caption',
  color,
  align = 'left',
  urgent = tone === 'danger',
  spokenOnly = false,
  style,
}: StatusTextProps) {
  const theme = useTheme();
  const line = useLineHeight(variant);
  const words = children || null;
  useAnnounce(words, urgent);
  const settled = useSettled(words !== null && !spokenOnly && !urgent);

  if (spokenOnly ? !web : words === null) return null;

  const ink: ColorToken = color ?? (tone === 'quiet' ? 'onSurfaceVariant' : tone);
  const glyph = icon === undefined && tone !== 'quiet' ? toneIcon[tone] : icon;
  return (
    <View
      {...(web ? { role: urgent ? 'alert' : 'status' } : null)}
      style={
        spokenOnly
          ? styles.spokenOnly
          : [styles.row, { gap: theme.space[1.5] }, align === 'center' ? styles.centred : null, style]
      }
    >
      {glyph && !spokenOnly ? (
        <View style={[styles.glyph, { height: line }]}>
          <Icon icon={glyph} size="sm" color={ink} />
        </View>
      ) : null}
      {words === null ? null : (
        <Text key={settled ? 'said' : 'new'} variant={variant} color={ink} align={align} style={styles.words}>
          {words}
        </Text>
      )}
    </View>
  );
}

const web = Platform.OS === 'web';

/**
 * Web: a role=status region speaks what is added to it, not what it arrived with. So a moment after
 * one is in the page its words are put in again (a new key), and only then are they news. Not for
 * an alert, which speaks as it arrives, nor for `spokenOnly`, which is in the page before its words:
 * those would be said twice.
 */
function useSettled(present: boolean): boolean {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!web || !present) return undefined;
    const timer = setTimeout(() => setSettled(true), SETTLE_MS);
    return () => {
      clearTimeout(timer);
      setSettled(false);
    };
  }, [present]);
  return settled;
}

const SETTLE_MS = 100;

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  centred: { justifyContent: 'center' },
  glyph: { justifyContent: 'center' },
  words: { flexShrink: 1 },
  // Read by a screen reader, seen by nobody: display none would silence it.
  spokenOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});
