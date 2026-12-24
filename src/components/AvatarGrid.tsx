import { useWindowDimensions, View } from 'react-native';

import { lookOf, MONSTERS, monsterOf, monsterWords, thingOf } from '@/lib/look';
import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { PickDisc } from './PickDisc';
import { useRovingKeys } from './useRovingKeys';

/**
 * The 8 monsters to pick from (.mf-avatar-grid, .mf-avatar-pick): two rows of four, 16px apart, from
 * edge to edge, so the grid lines up with the words and the button around it. Faces of 64, and of 48
 * under 360px wide: there the ring of the picked one keeps clear of its neighbours.
 * Each wears what the picked one wears, so <WearGrid> under it shows at once on all of them.
 * Order is the AvatarIndex order (0 you ... 7 lena): never reorder.
 *
 * A radio group named `accessibilityLabel`. Each radio says what the monster looks like and which of
 * the eight it is: "Green, three eyes, two little fangs. 4 of 8". Web: Tab reaches the picked one,
 * the arrow keys move the pick.
 *
 * Lives in the "Pick your monster" popup opened by "Change avatar" on Your profile.
 * Picking only selects; the popup's "Save" button writes it.
 *
 * Used by: 43-AvatarPicker.
 */
export type AvatarGridProps = {
  /** A look, 0 to 79. */
  value: number;
  /** The look with another monster: what it wears stays. */
  onChange: (look: number) => void;
  accessibilityLabel: string;
};

const all = Array.from({ length: MONSTERS }, (_, monster) => ({ key: String(monster) }));
const rows = [all.slice(0, 4), all.slice(4)];

export function AvatarGrid({ value, onChange, accessibilityLabel }: AvatarGridProps) {
  const { layout, space } = useTheme();
  const narrow = useWindowDimensions().width < layout.compactWidth;
  const pick = (key: string) => onChange(lookOf(Number(key), thingOf(value)));
  const picked = String(monsterOf(value));
  const { group, tabIndex } = useRovingKeys(all, picked, pick);
  return (
    <View {...group} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={{ gap: space[4] }}>
      {rows.map((row) => (
        <View key={row[0].key} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {row.map(({ key }) => {
            const look = lookOf(Number(key), thingOf(value));
            return (
              <PickDisc
                key={key}
                label={`${monsterWords(look)}. ${Number(key) + 1} of ${MONSTERS}`}
                picked={key === picked}
                tabIndex={tabIndex(key)}
                onPick={() => pick(key)}
              >
                <Avatar face={look} size={narrow ? 'md' : 'chain'} selected={key === picked} />
              </PickDisc>
            );
          })}
        </View>
      ))}
    </View>
  );
}
