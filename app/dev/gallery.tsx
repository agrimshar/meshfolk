import { Redirect } from 'expo-router';
import { lazy, Suspense } from 'react';

import { pageMetadata } from '@/shell/pageMeta';

// Loaded only in development. `__DEV__` is a build-time constant, so a production bundle
// holds neither the gallery nor its sample data.
const GalleryScreen = __DEV__
  ? lazy(() => import('@/dev/gallery/GalleryScreen').then((m) => ({ default: m.GalleryScreen })))
  : null;

/** Development only. /dev/gallery (web) or meshfolk://dev/gallery. Production builds go to /. */
export default function Gallery() {
  if (!GalleryScreen) return <Redirect href="/" />;
  return (
    <Suspense fallback={null}>
      <GalleryScreen />
    </Suspense>
  );
}

export const generateMetadata = () => pageMetadata('/dev/gallery');
