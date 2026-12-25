import type { ReactNode } from 'react';

import { useTheme } from '@/theme';

import { Touchable } from './Touchable';

export type PickDiscProps = {
  /** What it looks like: the choice is a picture. */
  label: string;
  picked: boolean;
  /** From useRovingKeys. */
  tabIndex: 0 | -1 | undefined;
  onPick: () => void;
  /** A round drawing with its own ring when picked (Avatar `selected`, or the same ring). */
  children: ReactNode;
};

/** One round picture to pick, in AvatarGrid and WearGrid: a radio with a 48px target. */
export function PickDisc({ label, picked, tabIndex, onPick, children }: PickDiscProps) {
  const { radius } = useTheme();
  return (
    <Touchable
      onPress={onPick}
      tabIndex={tabIndex}
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ checked: picked }}
      style={{ borderRadius: radius.pill }}
    >
      {children}
    </Touchable>
  );
}
