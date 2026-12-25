import { useWindowDimensions, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { bareHead } from '@/assets/monsters/wears';
import { lookOf, monsterOf, THINGS, thingOf, thingWords } from '@/lib/look';
import { useTheme } from '@/theme';

import { decorativeSvg } from './decorative';
import { PickDisc } from './PickDisc';
import { useRovingKeys } from './useRovingKeys';
import { Worn } from './Worn';

/**
 * The things a monster can wear, and nothing: two rows of five, 12px apart, from edge to edge like
 * <AvatarGrid> above it. Discs of 48, and of 38 under 360px wide, each with a plain head without a
 * face that has the thing on. The picked one has the ring of a picked face, 2px and 3px out.
 *
 * A radio group named `accessibilityLabel`; each radio is the name of the thing ("Beanie",
 * "Nothing"). Web: Tab reaches the picked one, the arrow keys move the pick.
 *
 * Used by: 43-AvatarPicker.
 */
export type WearGridProps = {
  /** A look, 0 to 79. */
  value: number;
  /** The look with another thing on: the monster stays. */
  onChange: (look: number) => void;
  accessibilityLabel: string;
};

const DISC = 48;
/** Five of these with their rings fit 240, the inside of a popup at 320 wide. */
const NARROW_DISC = 38;
const RING = { width: 2, offset: 3 };

const all = Array.from({ length: THINGS }, (_, thing) => ({ key: String(thing) }));
const rows = [all.slice(0, 5), all.slice(5)];

export function WearGrid({ value, onChange, accessibilityLabel }: WearGridProps) {
  const { colors, layout, radius, space } = useTheme();
  const px = useWindowDimensions().width < layout.compactWidth ? NARROW_DISC : DISC;
  const pick = (key: string) => onChange(lookOf(monsterOf(value), Number(key)));
  const picked = String(thingOf(value));
  const { group, tabIndex } = useRovingKeys(all, picked, pick);
  const out = -(RING.width + RING.offset);
  return (
    <View {...group} accessibilityRole="radiogroup" accessibilityLabel={accessibilityLabel} style={{ gap: space[3] }}>
      {rows.map((row) => (
        <View key={row[0].key} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          {row.map(({ key }) => (
            <PickDisc key={key} label={thingWords(Number(key))} picked={key === picked} tabIndex={tabIndex(key)} onPick={() => pick(key)}>
              <View style={{ width: px, height: px, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.tintMist }}>
                <Svg width={px} height={px} viewBox="0 0 108 108" {...decorativeSvg}>
                  <Path d={bareHead} fill={colors.onPlate} opacity={0.16} />
                </Svg>
                <Worn thing={Number(key)} px={px} />
              </View>
              {key === picked ? (
                <View
                  pointerEvents="none"
                  style={{
                    position: 'absolute',
                    top: out,
                    right: out,
                    bottom: out,
                    left: out,
                    borderRadius: radius.pill,
                    borderWidth: RING.width,
                    borderColor: colors.onSurface,
                  }}
                />
              ) : null}
            </PickDisc>
          ))}
        </View>
      ))}
    </View>
  );
}
