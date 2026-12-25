import { View } from 'react-native';

import { toneColors, useTheme, type ColorToken, type Tone } from '@/theme';

import { Icon, type LucideIcon } from './Icon';

/**
 * An icon on a rounded square: the start of a list row, a card about a thing. A circle is
 * always a person. sm 32 (rows), md 40, lg 56 (`theme.icon.tile`). Fill `secondaryContainer`,
 * or a tone's quiet pair. Decorative: the words beside it say the same.
 *
 * Used by: ListRow.
 */
export type IconTileProps = {
  icon: LucideIcon;
  /** @default 'sm' */
  size?: 'sm' | 'md' | 'lg';
  tone?: Tone;
};

const glyph = { sm: 'sm', md: 'close', lg: 'md' } as const;

export function IconTile({ icon, size = 'sm', tone }: IconTileProps) {
  const theme = useTheme();
  const { box, radius } = theme.icon.tile[size];
  const [fill, ink]: [ColorToken, ColorToken] = tone
    ? [toneColors[tone].container, toneColors[tone].onContainer]
    : ['secondaryContainer', 'onSecondaryContainer'];
  return (
    <View
      aria-hidden
      style={{
        width: box,
        height: box,
        borderRadius: radius,
        flexShrink: 0,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors[fill],
      }}
    >
      <Icon icon={icon} size={glyph[size]} color={ink} />
    </View>
  );
}
