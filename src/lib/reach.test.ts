import { describe, expect, it } from 'vitest';

import { isUp, reachConfig } from './reach';

describe('asking whether the server can be reached', () => {
  const config = reachConfig('https://server.example');

  it('asks our own server and never the system, which asks Google', () => {
    expect(config.reachabilityUrl).toBe('https://server.example/auth/v1/health');
    expect(config.useNativeReachability).toBe(false);
  });

  it('counts every answer, also a refusal', async () => {
    for (const status of [200, 401, 503]) expect(await config.reachabilityTest?.(new Response(null, { status }))).toBe(true);
  });

  it('is up until something says otherwise', () => {
    expect(isUp({ isConnected: null, isInternetReachable: null })).toBe(true);
    expect(isUp({ isConnected: true, isInternetReachable: null })).toBe(true);
    expect(isUp({ isConnected: true, isInternetReachable: false })).toBe(false);
    expect(isUp({ isConnected: false, isInternetReachable: null })).toBe(false);
  });
});
