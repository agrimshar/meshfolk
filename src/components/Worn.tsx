import { memo } from 'react';
import { StyleSheet } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';

import { wears } from '@/assets/monsters/wears';
import { useTheme } from '@/theme';

import { decorativeSvg } from './decorative';

/** Below this the folds, ribs and veins are left out. */
const FINE_FROM = 32;

export type WornProps = {
  /** 0 to 9: thingOf(look). 0 draws nothing. */
  thing: number;
  /** Whose head: monsterOf(look). Without it, any head: the picker's bare one. */
  monster?: number;
  /** The width and height of the drawing under it. */
  px: number;
};

/**
 * What a monster wears (assets/monsters/wears.ts), as a layer over its drawing: the parent gives the
 * square and the round clip. The monster under it stays exactly as it was drawn. The colours are
 * tokens that are the same by day and by night, as the monsters' own are. Decorative: lookWords()
 * has the words. Not exported: <Avatar> and <WearGrid> put it where it belongs.
 */
export const Worn = memo(function Worn({ thing, monster, px }: WornProps) {
  const { colors } = useTheme();
  const wear = wears[thing];
  if (!wear || wear.marks.length === 0) return null;
  const here = monster === undefined ? undefined : wear.on?.[monster];
  const [x, y] = here?.move ?? [0, 0];
  return (
    <Svg width={px} height={px} viewBox="0 0 108 108" style={StyleSheet.absoluteFill} {...decorativeSvg}>
      <G x={x} y={y}>
        {(here?.marks ?? wear.marks).map((mark, i) =>
          mark.fine && px < FINE_FROM ? null : (
            <Path
              key={i}
              d={mark.d}
              fill={mark.fill ? colors[mark.fill] : 'none'}
              stroke={mark.line ? colors[mark.ink ?? 'onPlate'] : 'none'}
              strokeWidth={mark.line}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ),
        )}
      </G>
    </Svg>
  );
});
