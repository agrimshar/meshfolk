import { Platform, View } from 'react-native';

import { useFontScale, useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { Glass } from './Glass';
import { Icon, type LucideIcon } from './Icon';
import { IconButton } from './IconButton';
import { icons } from './icons';
import { Text } from './Text';
import { Touchable } from './Touchable';
import { useLineHeight } from './useLineHeight';

/**
 * One quiet suggestion about something that really happened, with one thing to do and a way to
 * put it away: "You met Priya yesterday" over "Write a private line". At most one on a screen. It asks
 * once: `onDismiss` ends that reason for good. Never the words of an ask or a private line.
 *
 * A low glass card (`radius.xl`) for one row at the foot of a screen, over what the screen shows:
 * a person's `face` (32px) or the `icon`, `title` (<Text variant="label">), and under it the action
 * with a chevron. All of it is the press, named "You met Priya yesterday. Write a private line"; the X at the
 * end is "Dismiss". 56px tall, 72 with three lines of words. It fills the row it stands in.
 *
 * `lines`: how many lines of words the place has room for. The title comes first: it may take them
 * all, and the action shows under it where a line is left (else it is only said). From
 * `layout.largeText` on, and with 2 lines, the title has them to itself; at large text the face gives
 * its place to the words. On two lines it grows to 150% at most.
 */
export type StepCardProps = {
  /** Where the step is about no one person. */
  icon: LucideIcon;
  /** A person's face in place of the icon, when the step is about them. */
  face?: number;
  title: string;
  /** A verb, two or three words: "Write a private line". */
  action: { label: string; onPress: () => void };
  onDismiss: () => void;
  /** @default 3 */
  lines?: 2 | 3;
};

/** How far a title grows where it has two lines: as far as a serif title does. */
const TWO_LINES_MAX = 1.5;

export function StepCard({ icon, face, title, action, onDismiss, lines = 3 }: StepCardProps) {
  const { layout, radius, space, type } = useTheme();
  const scale = useFontScale();
  const large = scale >= layout.largeText;
  const line = useLineHeight('label');
  const alone = lines === 2 || large;
  // A phone takes the limit as a prop, the web's text styles have the scale in them already.
  const limit = lines === 2 ? TWO_LINES_MAX / scale : 1;
  const { fontSize = 0, lineHeight = 0 } = type.label;
  const limited = Platform.OS === 'web' && limit < 1 ? { fontSize: fontSize * limit, lineHeight: lineHeight * limit } : null;
  return (
    <Glass radius={radius.xl} role="group" aria-label={title} style={{ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center' }}>
      <Touchable
        feedback="glass"
        onPress={action.onPress}
        accessibilityLabel={`${title}. ${action.label}`}
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: space[14],
          flexDirection: 'row',
          alignItems: 'center',
          gap: space[3],
          paddingLeft: space[3],
          paddingVertical: space[1.5],
          borderRadius: radius.xl,
        }}
      >
        {large ? null : face === undefined ? (
          <View style={{ width: space[8], alignItems: 'center' }}>
            <Icon icon={icon} />
          </View>
        ) : (
          <Avatar face={face} size="sm" />
        )}
        {/* As high as the lines there are: a title that needs the third pushes the action out of it. */}
        <View style={{ flex: 1, minWidth: 0, ...(alone ? null : { maxHeight: lines * line, overflow: 'hidden' }) }}>
          <Text variant="label" numberOfLines={lines} style={limited} {...(lines === 2 ? { maxFontSizeMultiplier: TWO_LINES_MAX } : null)}>
            {title}
          </Text>
          {alone ? null : (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text variant="bodySmall" color="onSurfaceVariant" numberOfLines={1} style={{ flexShrink: 1 }}>
                {action.label}
              </Text>
              <Icon icon={icons.rowChevron} size="sm" color="onSurfaceVariant" />
            </View>
          )}
        </View>
      </Touchable>
      <IconButton icon={icons.close} variant="close" accessibilityLabel="Dismiss" onPress={onDismiss} style={{ marginHorizontal: large ? -space[1] : 0 }} />
    </Glass>
  );
}
