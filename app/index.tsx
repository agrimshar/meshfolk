import { Redirect, type Href } from 'expo-router';

import { returnToStore } from '@/features/auth/returnTo';
import { useSession } from '@/features/auth/session';
import { isCodePath } from '@/lib/routes';
import { useStore } from '@/lib/store';
import { pageMetadata } from '@/shell/pageMeta';

/**
 * `/`: send the person where the gate says they belong. Signed in and onboarded: Network, or
 * the route a link opened (src/features/auth/returnTo.ts; in Expo Go every launch link
 * starts here). A code link (/c/<token>) goes to its own screen whatever the session.
 */
export default function Index() {
  const { status } = useSession();
  const returnTo = useStore(returnToStore);
  if (returnTo && isCodePath(returnTo)) return <Redirect href={returnTo as Href} />;
  if (status === 'signedOut') return <Redirect href="/sign-in" />;
  if (status === 'needsOnboarding') return <Redirect href="/name" />;
  return <Redirect href={(returnTo ?? '/network') as Href} />;
}

export const generateMetadata = () => pageMetadata('/');
