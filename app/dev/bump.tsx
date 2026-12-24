import { Redirect } from 'expo-router';
import { lazy, Suspense } from 'react';

import { pageMetadata } from '@/shell/pageMeta';

// Loaded only in development. `__DEV__` is a build-time constant, so a production bundle
// holds neither the screen nor its direct import of expo-sensors.
const BumpGateScreen = __DEV__
  ? lazy(() => import('@/dev/bump/BumpGateScreen').then((m) => ({ default: m.BumpGateScreen })))
  : null;

/**
 * Development only. /dev/bump: the accelerometer readings that set the bump threshold
 * (bump handoff, Gate 0). Production builds go to /.
 */
export default function BumpGate() {
  if (!BumpGateScreen) return <Redirect href="/" />;
  return (
    <Suspense fallback={null}>
      <BumpGateScreen />
    </Suspense>
  );
}

export const generateMetadata = () => pageMetadata('/dev/bump');
