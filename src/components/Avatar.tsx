import { View, type StyleProp, type ViewStyle } from 'react-native';

import { avatarFaces, type AvatarIndex } from '@/assets/monsters';
import { monsterOf, thingOf } from '@/lib/look';
import { useTheme, type ColorToken } from '@/theme';

import { Worn } from './Worn';

export type AvatarSize = 'by' | 'xs' | 'sm' | 'bloomSm' | 'md' | 'chain' | 'lg' | 'me' | 'xl' | 'hero';

/** Pixel sizes, from meshfolk.css. */
export const avatarSizes: Record<AvatarSize, number> = {
  /** 16: next to a sender name above a bubble (.mf-bubble__by .mf-avatar). */
  by: 16,
  /** 30 (.mf-avatar--xs): the group chat header's stack under 360px wide (fixes F14). */
  xs: 30,
  /** 32: in stacks, the search bar, the Network header (.mf-avatar--sm). */
  sm: 32,
  /** 44: bloom petals, and the direct chat header's face (F14), on a screen under 360px wide (fixes handoff F10). */
  bloomSm: 44,
  /** 48: rows, request cards, chat headers, bloom petals (.mf-avatar, --md, --bloom); the Ask popup chain under 360px wide (IntroChain). */
  md: 48,
  /** 64: the Ask popup chain and the avatar picker (.mf-chain--lg, .mf-avatar-pick); the picker takes 48 under 360px wide. */
  chain: 64,
  /** 72: popups (.mf-avatar--lg). */
  lg: 72,
  /** 80: You at the heart of the Network bloom (.mf-net-me). */
  me: 80,
  /** 96: Your profile, Introduced contact (.mf-avatar--xl). */
  xl: 96,
  /** 128: a direct connection's profile, on the paper band (frame 2.4). */
  hero: 128,
};

/**
 * Disc colour behind each face (the mf-avatar--* tint the screens pair with it). The
 * drawing has its own disc; this shows as the thin ring around it.
 */
const faceTint: Record<AvatarIndex, ColorToken> = {
  0: 'tintSlate',
  1: 'tintPine',
  2: 'tintFog',
  3: 'tintMist',
  4: 'tintFog',
  5: 'tintSlate',
  6: 'tintPine',
  7: 'tintMist',
};

export type AvatarProps = {
  /**
   * A look, 0 to 79, as every answer gives it: the monster and what it wears, in one number
   * (src/lib/look.ts). Pass it on as it is. 0 to 7 are the bare monsters, in "Pick your monster"
   * order: 0 you, 1 sam, 2 priya, 3 ari, 4 mae, 5 omar, 6 jun, 7 lena.
   * Out-of-range values wrap (never crash on bad data).
   */
  face: number;
  /** @default 'md' */
  size?: AvatarSize;
  /**
   * Weak tie: an introduced contact, not met in person. Draws the dashed ring
   * (.mf-avatar--introduced: 2px dashed, 2px out; at `xl` .mf-avatar--pending: 1.5px,
   * 4px out). Always pair it with the words "Introduced by Sam" nearby.
   */
  weakTie?: boolean;
  /** Picked in the avatar grid: 2px solid on-surface ring, 3px out (.mf-avatar-pick[aria-pressed]). */
  selected?: boolean;
  /**
   * A ring in the ground colour that separates the avatar from what is behind it:
   * - stack: 2px `surface` (.mf-avatars, overlapping avatars)
   * - bloom: 3px `surface` then 1px `outline` (.mf-avatar--bloom, petal tips)
   * - me: 4px `surface` then 2px `primary` (.mf-net-me, You in the bloom)
   */
  halo?: 'stack' | 'bloom' | 'me';
  /** Set when the avatar stands alone for a person ("Sam"). Omit when a name is next to it (decorative). */
  accessibilityLabel?: string;
  /** Layout only (margins, negative margin in stacks). */
  style?: StyleProp<ViewStyle>;
};

/**
 * A monster face on its own disc (.mf-avatar). No photos in Meshfolk: every person is
 * one of 8 faces with one of 9 things on, or nothing: 80 looks, so that two people in one network
 * rarely look the same. Assigned from their id and changeable on Your profile. When two do look the
 * same nothing is done about it: the name is always there.
 * Never recolour the drawing. Friends of friends never get an avatar.
 */
export function Avatar({ face, size = 'md', weakTie, selected, halo, accessibilityLabel, style }: AvatarProps) {
  const theme = useTheme();
  const index = monsterOf(face) as AvatarIndex;
  const { Svg } = avatarFaces[index];
  const px = avatarSizes[size];

  const haloShadow =
    halo === 'stack'
      ? `0 0 0 2px ${theme.colors.surface}`
      : halo === 'bloom'
        ? `0 0 0 3px ${theme.colors.surface}, 0 0 0 4px ${theme.colors.outline}`
        : halo === 'me'
          ? `0 0 0 4px ${theme.colors.surface}, 0 0 0 6px ${theme.colors.primary}`
          : undefined;

  // CSS outlines do not take layout space: draw rings as absolute views outside the disc.
  let ring: { width: number; offset: number; color: ColorToken; dashed: boolean } | null = null;
  if (selected) ring = { width: 2, offset: 3, color: 'onSurface', dashed: false };
  else if (weakTie)
    ring = size === 'xl'
      ? { width: 1.5, offset: 4, color: 'onSurfaceVariant', dashed: true }
      : { width: 2, offset: 2, color: 'onSurfaceVariant', dashed: true };

  return (
    <View
      accessible={!!accessibilityLabel}
      accessibilityRole={accessibilityLabel ? 'image' : undefined}
      accessibilityLabel={accessibilityLabel}
      aria-hidden={accessibilityLabel ? undefined : true}
      importantForAccessibility={accessibilityLabel ? 'yes' : 'no-hide-descendants'}
      style={[{ width: px, height: px, borderRadius: theme.radius.pill, boxShadow: haloShadow }, style]}
    >
      <View
        style={{
          width: px,
          height: px,
          borderRadius: theme.radius.pill,
          overflow: 'hidden',
          backgroundColor: theme.colors[faceTint[index]],
        }}
      >
        <Svg width={px} height={px} />
        <Worn thing={thingOf(face)} monster={index} px={px} />
      </View>
      {ring ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: -(ring.offset + ring.width),
            left: -(ring.offset + ring.width),
            right: -(ring.offset + ring.width),
            bottom: -(ring.offset + ring.width),
            borderRadius: theme.radius.pill,
            borderWidth: ring.width,
            borderStyle: ring.dashed ? 'dashed' : 'solid',
            borderColor: theme.colors[ring.color],
          }}
        />
      ) : null}
    </View>
  );
}
