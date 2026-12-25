import { EmptyState, Screen } from '@/components';
import { nav, routes } from '@/lib/nav';

/**
 * An address that leads nowhere. Route: app/+not-found.tsx. Not in the design: copy decided here.
 * "Go to meshfolk" lands where the gate says (Sign in, the first-name step, or Network).
 */
export function NotFoundScreen() {
  return (
    <Screen bottom={0}>
      <EmptyState
        scene="binoculars"
        title="Nothing here"
        body="This page does not exist. The link may be old, or cut short."
        primaryAction={{ label: 'Go to meshfolk', onPress: () => nav.replace('/') }}
        quietAction={{ label: 'Help and contact', onPress: () => nav.push(routes.help) }}
        bottomPadding={40}
      />
    </Screen>
  );
}
