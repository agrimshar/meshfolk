import type { ReactNode } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { useTheme } from '@/theme';

import { avatarSizes } from './Avatar';
import { useQuietFill } from './ground';
import { SkeletonCard, SkeletonCircle, SkeletonLine, SkeletonProfile, SkeletonRow } from './Skeleton';
import { useFrameInsets } from './useFrameInsets';

export type LoadingShape = 'rows' | 'words' | 'card' | 'profile' | 'chat' | 'network';

/** What each kind of screen looks like before its content comes, in the places the content will have (ScreenState). */
export const loadingShapes: Record<LoadingShape, () => ReactNode> = {
  rows: Rows,
  words: Words,
  card: Card,
  profile: Profile,
  chat: Chat,
  network: Network,
};

function Rows() {
  const { space } = useTheme();
  return (
    <View style={{ paddingTop: space[4], paddingHorizontal: space[2] }}>
      {[0, 1, 2, 3, 4].map((row) => (
        <SkeletonRow key={row} />
      ))}
    </View>
  );
}

/** My own words, large on the paper, and a quiet line under them. */
function Words() {
  const { space } = useTheme();
  return (
    <View style={{ paddingTop: space[4], paddingHorizontal: space[2], gap: space[10] }}>
      {(['72%', '56%'] as const).map((width) => (
        <View key={width} style={{ gap: space[2] }}>
          <SkeletonLine variant="popupTitle" width={width} />
          <SkeletonLine variant="bodySmall" width="28%" />
        </View>
      ))}
    </View>
  );
}

function Card() {
  const { space } = useTheme();
  return (
    <View style={{ paddingTop: space[5] }}>
      <SkeletonCard>
        <SkeletonRow />
        <SkeletonRow />
        <SkeletonRow />
      </SkeletonCard>
    </View>
  );
}

function Profile() {
  const { space } = useTheme();
  return (
    <View style={{ paddingTop: space[1] }}>
      <SkeletonProfile />
    </View>
  );
}

const BUBBLES: { mine: boolean; width: `${number}%`; lines: 1 | 2 }[] = [
  { mine: false, width: '58%', lines: 2 },
  { mine: false, width: '36%', lines: 1 },
  { mine: true, width: '64%', lines: 2 },
  { mine: false, width: '48%', lines: 1 },
  { mine: true, width: '32%', lines: 1 },
];

/** Bubbles at the foot of the thread, where the newest message is. */
function Chat() {
  const { colors, radius, space, type } = useTheme();
  const fill = useQuietFill();
  const line = type.body.lineHeight ?? 0;
  return (
    <View style={{ gap: space[2], paddingTop: space[4], paddingHorizontal: space[4] }}>
      {BUBBLES.map(({ mine, width, lines }, i) => (
        <View
          key={i}
          style={{
            alignSelf: mine ? 'flex-end' : 'flex-start',
            width,
            height: lines * line + space[5],
            borderRadius: radius.md,
            backgroundColor: colors[fill],
          }}
        />
      ))}
    </View>
  );
}

/** Where the middle of each face is. You: where the map has you (network-graph/geometry.ts, HEART_IN_BAND). */
const FACES: { size: 'me' | 'md'; left: `${number}%`; top: `${number}%` }[] = [
  { size: 'me', left: '50%', top: '53.5%' },
  { size: 'md', left: '30%', top: '22%' },
  { size: 'md', left: '86%', top: '30%' },
  { size: 'md', left: '16%', top: '72%' },
  { size: 'md', left: '74%', top: '80%' },
];

/** You in the middle, a few faces around, between the search bar and the row over the tab bar. */
function Network() {
  const { layout, space } = useTheme();
  const frame = useFrameInsets();
  const { height } = useWindowDimensions();
  const band = height - frame.top(56) - space[14] - frame.bottom(layout.allPeopleBottom) - HOME_ROW;
  return (
    <View style={{ width: '100%', height: band }}>
      {FACES.map(({ size, left, top }) => (
        <View key={left} style={{ position: 'absolute', left, top, margin: -avatarSizes[size] / 2 }}>
          <SkeletonCircle size={size} />
        </View>
      ))}
    </View>
  );
}

/** The row with "All people" and the next step (src/features/network/homeLayout.ts). */
const HOME_ROW = 72;
