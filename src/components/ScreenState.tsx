import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { View } from 'react-native';

import type { MonsterSceneName } from '@/assets/monsters';
import { nativeScreenReaderHidden } from '@/lib/accessibility';
import { useIsOnline } from '@/lib/online';
import { useTheme } from '@/theme';

import { EmptyState, type StateAction } from './EmptyState';
import { loadingShapes, type LoadingShape } from './loadingShapes';
import { problemCopy, type Problem } from './screenStateCopy';
import { Skeleton } from './Skeleton';
import { StatusText } from './StatusText';

export type { LoadingShape };

export type ScreenStateProps = {
  /** loading and error become `offline` by themselves while the phone is offline. */
  state: 'loading' | Problem;
  /** The hook's line (src/lib/errors.ts), under the title. Without it the state has words of its own. */
  message?: string | null;
  /** "Try again". Give it whenever trying again can help. Offline it cannot: the button is not there, and this is called once when the phone is back. */
  onRetry?: () => void;
  /** "Go back", the next step of `unavailable`. The other states have the screen's own back button. */
  onBack?: () => void;
  /** A better next step than "Go back", or a quiet second one next to "Try again". */
  action?: StateAction;
  /**
   * loading: what will stand here. rows: people on the paper. words: my own, large. card: rows in a card (Inbox).
   * profile: a person's page. chat: bubbles. network: the faces. @default 'rows'
   */
  shape?: LoadingShape;
  /** What the screen draws over its foot. @default 'tabBar' */
  foot?: 'tabBar' | 'composer' | 'none';
  /** Under a scrim (Network with the search bar open): iOS and Android screen readers skip it. @default false */
  underScrim?: boolean;
};

/**
 * What stands in the place of a screen's content while there is none: it is loading, it failed,
 * the phone is offline, or it is not for this person to see. Fills the space it is given, under
 * the screen's header. Every screen that loads uses this one, so they all wait and fail alike.
 *
 * - loading: the shapes of what is coming (Skeleton), after a moment, so a fast load shows
 *   nothing. A load of more than a second is said aloud ("Loading").
 * - error: a tangled monster, what happened, "Try again".
 * - offline: a sleeping monster and no "Try again", which could not help. The load goes on by itself
 *   when the phone is back.
 * - unavailable: a monster at a closed door, the hook's line, "Go back". One line for every reason
 *   (gone, closed, blocked, never there): never say more than that line does.
 * The last three are announced when they appear, title first.
 *
 * An empty list is not a problem: that is <EmptyState>. Something that failed while the screen
 * still has content is a Banner, a Toast or a StatusText next to it.
 *
 * @example
 * if (m.status === 'loading') return <ScreenState state="loading" shape="card" />;
 * if (m.status === 'error') return <ScreenState state="error" message={m.error} onRetry={m.retry} />;
 */
export function ScreenState({
  state,
  message,
  onRetry,
  onBack,
  action,
  shape = 'rows',
  foot = 'tabBar',
  underScrim = false,
}: ScreenStateProps) {
  const theme = useTheme();
  const online = useIsOnline();
  const shown = !online && (state === 'loading' || state === 'error') ? 'offline' : state;
  useRetryOnceBack(state === 'error', online, onRetry);
  const Shape = loadingShapes[shape];
  const clearance = { tabBar: theme.layout.tabBarClearance, composer: theme.layout.composerClearance, none: theme.space[12] }[foot];

  if (shown === 'loading') {
    return (
      <View
        // A chat starts at its newest message, at the foot.
        style={{ flex: 1, overflow: 'hidden', paddingBottom: clearance, justifyContent: shape === 'chat' ? 'flex-end' : 'flex-start' }}
        {...nativeScreenReaderHidden(underScrim)}
      >
        <Skeleton label="Loading">
          <Shape />
        </Skeleton>
        {underScrim ? null : <SlowLoad />}
      </View>
    );
  }

  const retry = onRetry && shown !== 'offline' ? { label: 'Try again', onPress: onRetry } : undefined;
  const step = action ?? (shown === 'unavailable' && onBack ? { label: 'Go back', onPress: onBack } : undefined);
  // The hook's line was written for what it knew. Offline is what we know now.
  const { title, body } = problemCopy(shown, shown === state ? message : null);
  return (
    <View style={{ flex: 1 }} {...nativeScreenReaderHidden(underScrim)}>
      <EmptyState
        announced={!underScrim}
        scene={SCENE[shown]}
        title={title}
        body={body}
        primaryAction={retry ?? step}
        quietAction={retry ? step : undefined}
        bottomPadding={clearance}
      />
    </View>
  );
}

const SCENE: Record<Problem, MonsterSceneName> = { error: 'tangle', offline: 'sleepy', unavailable: 'knock' };

/** A load that failed starts again when the phone comes back. One that still waits does so by itself (TanStack Query). */
function useRetryOnceBack(failed: boolean, online: boolean, retry: (() => void) | undefined) {
  const wasOffline = useRef(false);
  const again = useEffectEvent(() => retry?.());
  useEffect(() => {
    if (online && wasOffline.current && failed) again();
    wasOffline.current = !online;
  }, [online, failed]);
}

/** "Loading", said once, when it takes longer than a moment. */
function SlowLoad() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  return <StatusText spokenOnly>{slow ? 'Loading' : null}</StatusText>;
}

const SLOW_MS = 1000;
