import type { LucideIcon, LucideProps } from 'lucide-react-native';
import { forwardRef } from 'react';
import Svg, { Circle, Path } from 'react-native-svg';

/** Lucide's lines are 1.75; ours have filled beads on them, so 1.5 is as strong. */
const THREAD = 1.5 / 1.75;

/**
 * An icon of our own: a thread in the app's loose hand, with people on it as beads. In Lucide's box
 * (24) and with its props, so <Icon> draws it like the others. Shown to the app in icons.ts only.
 */
function threadIcon(name: string, thread: string, beads: readonly (readonly [x: number, y: number])[], r: number): LucideIcon {
  // The size and the colour come from <Icon>; `absoluteStrokeWidth` and `className` are Lucide's own.
  const ThreadIcon = forwardRef<Svg, LucideProps>(function ThreadIcon(
    { size = 24, color = 'currentColor', strokeWidth = 1.75, absoluteStrokeWidth: _absolute, className: _class, ...rest },
    ref,
  ) {
    return (
      <Svg ref={ref} width={size} height={size} viewBox="0 0 24 24" fill="none" {...rest}>
        <Path d={thread} stroke={color} strokeWidth={Number(strokeWidth) * THREAD} strokeLinecap="round" strokeLinejoin="round" />
        {beads.map(([cx, cy]) => (
          <Circle key={cx} cx={cx} cy={cy} r={r} fill={color} />
        ))}
      </Svg>
    );
  });
  ThreadIcon.displayName = name;
  return ThreadIcon as unknown as LucideIcon;
}

/** My network: three people on one thread that is wound round once and left loose. */
export const NetworkThread = threadIcon(
  'NetworkThread',
  'M15 3.3C9.6 2.2 4.3 5.7 3.9 11.2C3.5 16.8 8 20.7 12.8 20.1C17.9 19.5 20.8 15.2 20.1 10.9C19.4 7.1 16.2 5.2 11.8 6.4',
  [
    [4.6, 8.2],
    [11.4, 20.1],
    [19.9, 10.2],
  ],
  2.5,
);

/** An introduction: two people, and the knot that joins them. */
export const IntroductionKnot = threadIcon(
  'IntroductionKnot',
  'M4.2 15.4C9.4 16.8 15.4 13 14.9 9.2C14.5 6.2 8.9 6.8 9.4 10.2C9.9 13.8 14.8 15.6 19.8 14.2',
  [
    [4.2, 15.4],
    [19.8, 14.2],
  ],
  3,
);
