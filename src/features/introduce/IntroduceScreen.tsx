import { useLocalSearchParams } from 'expo-router';

import { isRouteId } from '@/lib/routes';

import type { Start } from './pairModel';
import { PickPersonStep } from './PickPersonStep';
import { SeeStep } from './SeeStep';
import { WriteStep } from './WriteStep';

/**
 * Introduce two people I met. Route: app/introduce.tsx, over the tabs. Three steps, each a screen of
 * its own, so Back works as everywhere: pick the second person (the first is known on their page,
 * else picked too), write one line to each, and look at exactly what each of them will see before
 * "Ask them both". The route says where we are (routes.introduce); the lines are in draft.ts.
 */
export function IntroduceScreen() {
  const params = useLocalSearchParams<{ with?: string; and?: string; see?: string; from?: string }>();
  const first = isRouteId(params.with) ? params.with : undefined;
  const second = isRouteId(params.and) ? params.and : undefined;
  const from: Start | undefined = params.from === 'people' || params.from === 'list' ? params.from : undefined;
  if (!first || !second) return <PickPersonStep first={first} from={from} />;
  const pair = { first, second, from };
  return params.see === '1' ? <SeeStep {...pair} /> : <WriteStep {...pair} />;
}
