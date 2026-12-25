import { View } from 'react-native';

import { Avatar, avatarSizes, CoveredFace } from '@/components';
import { Thread, THREAD_SWAY } from '@/components/hand/Thread';

/** Between Sam and the first of those he may know. */
const GAP = 56;
/** One covered face lies this far over the one before. */
const OVERLAP = 16;

/**
 * Sam, and on a thread from him one covered face, or up to three that overlap: he may know somebody.
 * The thread draws itself once when the result arrives, after `delay` ms. Every covered face is the
 * same drawing; who they are is not known here. Decorative: the words under it say it.
 */
export function MayKnow({ id, face, covered, delay }: { id: string; face: number; covered: number; delay: number }) {
  const [sam, them] = [avatarSizes.chain, avatarSizes.md];
  return (
    <View aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', alignItems: 'center' }}>
      <Thread across={sam / 2 + GAP + them / 2} seed={id} draws delay={delay} style={{ left: sam / 2, top: sam / 2 - THREAD_SWAY }} />
      <Avatar face={face} size="chain" />
      {Array.from({ length: covered }, (_, i) => (
        // The first lies on top, where the thread ends.
        <View key={i} style={{ marginLeft: i === 0 ? GAP : -OVERLAP, zIndex: covered - i }}>
          <CoveredFace size="md" />
        </View>
      ))}
    </View>
  );
}
