import { View } from 'react-native';

import { toneColors, useTheme, type ColorToken, type Tone } from '@/theme';

import { useQuietFill } from './ground';
import { Icon, type LucideIcon } from './Icon';
import { Text } from './Text';

/**
 * One or two words that say what something is or how it stands: "New", "Paused", "Off in
 * Settings". Never a count and never a judgement of a person. The word carries the meaning,
 * the tone only helps, so there is no badge without words.
 *
 * Shape: a pill, 28 tall and more with larger text, 12px sides, <Text variant="captionStrong">,
 * an optional 18px icon 6px before it. `neutral`: the quiet fill of what it sits on
 * (ground.tsx) with on-surface. A tone: its
 * quiet pair (container), or with `solid` its strong pair, for the one badge that must be seen.
 * Not a control. A request's status is <StatusPill>.
 */
export type BadgeProps = {
  label: string;
  /** @default 'neutral' */
  tone?: Tone | 'neutral';
  icon?: LucideIcon;
  /** The strong pair of a tone. @default false */
  solid?: boolean;
};

export function Badge({ label, tone = 'neutral', icon, solid = false }: BadgeProps) {
  const { colors, radius, space } = useTheme();
  const quietFill = useQuietFill();
  const names = tone === 'neutral' ? null : toneColors[tone];
  const fill: ColorToken = names ? names[solid ? 'solid' : 'container'] : solid ? 'inverseSurface' : quietFill;
  const ink: ColorToken = names ? names[solid ? 'onSolid' : 'onContainer'] : solid ? 'inverseOnSurface' : 'onSurface';
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: space[1.5],
        minHeight: 28,
        maxWidth: '100%',
        paddingVertical: space[1],
        paddingHorizontal: space[3],
        borderRadius: radius.pill,
        backgroundColor: colors[fill],
      }}
    >
      {icon ? <Icon icon={icon} size="sm" color={ink} /> : null}
      <Text variant="captionStrong" color={ink} style={{ flexShrink: 1 }}>
        {label}
      </Text>
    </View>
  );
}
