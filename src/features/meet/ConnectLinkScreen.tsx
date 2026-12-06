import { useLocalSearchParams } from 'expo-router';

import { ConfirmPopup, Screen } from '@/components';

import { useConnectLink } from './hooks';

/**
 * Opened from a scanned code's link: https://<web>/c/<token> on the web, meshfolk://c/<token>
 * in the app. Route: app/c/[token].tsx (outside the gate).
 *
 * A link never connects by itself (product rule 1). Signed in, the ground shows one confirm,
 * "Connect with this person?": "Connect" redeems the code and lands on Meet with the
 * Connected popup (or "That code has expired"); "Not now", Close, the scrim, Escape and
 * Android back go to Network. Inside a frame on the web there is no popup at all. Signed
 * out or onboarding, useConnectLink keeps the code and goes to Sign in (or the name step);
 * the person comes back here afterwards.
 */
export function ConnectLinkScreen() {
  const { token } = useLocalSearchParams<{ token?: string | string[] }>();
  const link = useConnectLink(Array.isArray(token) ? token[0] : token);
  return (
    <Screen>
      <ConfirmPopup {...link.confirm} confirmVariant="primary" />
    </Screen>
  );
}
