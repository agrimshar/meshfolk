import type { LucideIcon } from 'lucide-react-native';
import { Platform } from 'react-native';

import { useTheme, type ColorToken } from '@/theme';

import { decorativeSvg } from './decorative';

export type { LucideIcon };

export type IconProps = {
  /** A Lucide icon component from src/components/icons.ts. */
  icon: LucideIcon;
  /** md 24 (default, .mf-icon), sm 18 (.mf-icon--sm: chips, hints, link buttons), close 20 (popup close), empty 36 (.mf-empty__icon), ai 20 (icons.ai in the search bar, fixes handoff F8). */
  size?: 'md' | 'sm' | 'close' | 'empty' | 'ai';
  /** Colour token. @default 'onSurface' */
  color?: ColorToken;
};

/**
 * A Lucide icon at the design's size and stroke: 24px, 1.75 stroke, round caps
 * (design README, Icons). It keeps its size in a row whose words need the room. Decorative: the
 * control that holds it carries the accessibility label.
 */
export function Icon({ icon: LucideComponent, size = 'md', color = 'onSurface' }: IconProps) {
  const theme = useTheme();
  return (
    <LucideComponent
      size={theme.icon.size[size]}
      color={theme.colors[color]}
      strokeWidth={theme.icon.strokeWidth}
      style={fixed}
      {...decorativeSvg}
      {...lineIcon}
    />
  );
}

const fixed = { flexShrink: 0 } as const;
/** High contrast draws it in the system's own colour (src/theme/web.ts): the fill it was light on is gone. */
const lineIcon: object = Platform.OS === 'web' ? { 'data-icon': 'line' } : {};
