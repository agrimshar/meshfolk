// Can the phone reach our server? What NetInfo asks, and how its answer is read (src/lib/query.ts).
//
// On its own NetInfo asks a server of Google: on an iPhone once a minute, on Android through the
// system. That tells Google who has the app open, and it calls a phone offline wherever Google is
// blocked, although meshfolk works there. So the question goes to our own server, on both.
import type { NetInfoConfiguration, NetInfoState } from '@react-native-community/netinfo';

/**
 * Asked at every change of network, then once a minute, and every 5 seconds while no answer comes
 * (NetInfo's own times). The question carries no session. Any answer means that the server is there,
 * also a refusal; a hotel's sign-in page cannot answer in its place, because the address is https.
 */
export function reachConfig(serverUrl: string): Partial<NetInfoConfiguration> {
  return {
    reachabilityUrl: `${serverUrl}/auth/v1/health`,
    reachabilityMethod: 'GET',
    reachabilityTest: () => Promise.resolve(true),
    useNativeReachability: false,
  };
}

/** Up until something says otherwise: null is "not known yet". */
export function isUp(state: Pick<NetInfoState, 'isConnected' | 'isInternetReachable'>): boolean {
  return state.isConnected !== false && state.isInternetReachable !== false;
}
