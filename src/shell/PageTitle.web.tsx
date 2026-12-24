import { useSegments } from 'expo-router';
import { useEffect } from 'react';

import { routePattern } from '@/lib/report';

import { pageTitle } from './pageMeta';

/**
 * The browser tab follows the open route (./pageMeta.ts). Rendered once, in the root layout. The
 * exported HTML has its titles from `generateMetadata` in the route files. The exporter does not
 * run it for app/+not-found.tsx (Expo SDK 58), so that one page gets its title here.
 */
export function PageTitle() {
  const title = pageTitle(routePattern(useSegments()));
  useEffect(() => {
    document.title = title;
  }, [title]);
  // React moves a <title> to the head of the page it renders on the server.
  return typeof window === 'undefined' && title === pageTitle('/+not-found') ? <title>{title}</title> : null;
}
