import { Redirect } from 'expo-router';
import { lazy, Suspense } from 'react';

import { pageMetadata } from '@/shell/pageMeta';

// Loaded only in development. `__DEV__` is a build-time constant, so a production bundle
// holds neither the screen nor anything it imports (the seed accounts and their password).
const HarnessScreen = __DEV__
  ? lazy(() => import('@/dev/harness/HarnessScreen').then((m) => ({ default: m.HarnessScreen })))
  : null;

/**
 * Development only. /dev/harness?world=<seed world>: signs in a seed user and shows what each
 * data hook returns, with buttons for its actions. Production builds go to /.
 */
export default function Harness() {
  if (!HarnessScreen) return <Redirect href="/" />;
  return (
    <Suspense fallback={null}>
      <HarnessScreen />
    </Suspense>
  );
}

export const generateMetadata = () => pageMetadata('/dev/harness');
