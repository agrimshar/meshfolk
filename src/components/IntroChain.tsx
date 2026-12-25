import { useWindowDimensions, View } from 'react-native';

import { useTheme } from '@/theme';

import { Avatar } from './Avatar';
import { CoveredFace } from './CoveredFace';
import { Thread, THREAD_SWAY } from './hand/Thread';
import { CHAIN_FACE, CHAIN_LINK, chainFace } from './introChainSize';

/**
 * Me, the one I ask, and somebody they may know, on one thread (.mf-chain .mf-chain--lg). Header of
 * the "Ask Sam" popup and of my open ask.
 *
 * A row, aligned to the start, 16px below: my face, theirs, and a covered face (CoveredFace): whoever
 * it is, is not known here. 64px each and 28px between them; 48px on a narrow screen (window under
 * `layout.compactWidth`), so the chain clears the popup's close button at 320 (introChainSize.ts).
 *
 * The thread between them is dotted: nothing has happened yet. `asked`: my ask is with them, so the
 * first part is whole (`accent`). When it turns true while the chain is on screen, that part draws
 * itself, once, in `durations.progress`; with Reduce Motion it is there at once.
 *
 * One image for screen readers: "You, then {mutualName}, then someone they know" (fixes handoff F19:
 * a sentence names a person once).
 */
export type IntroChainProps = {
  myFace: number;
  mutualFace: number;
  mutualName: string;
  /** @default false */
  asked?: boolean;
};

export function IntroChain({ myFace, mutualFace, mutualName, asked = false }: IntroChainProps) {
  const theme = useTheme();
  const { width: windowWidth } = useWindowDimensions();
  const disc = chainFace(windowWidth, theme.layout.compactWidth);
  const size = disc === CHAIN_FACE.full ? 'chain' : 'md';
  const across = disc + CHAIN_LINK;
  const middle = { left: disc / 2, top: disc / 2 - THREAD_SWAY };
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={`You, then ${mutualName}, then someone they know`}
      style={{ flexDirection: 'row', gap: CHAIN_LINK, marginBottom: theme.space[4] }}
    >
      <Thread across={across} seed={`${mutualName}1`} dotted on={asked} style={middle} />
      <Thread across={across} seed={`${mutualName}2`} dotted on={false} style={{ ...middle, left: middle.left + across }} />
      <Avatar face={myFace} size={size} />
      <Avatar face={mutualFace} size={size} />
      <CoveredFace size={size} />
    </View>
  );
}
