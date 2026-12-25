import { describe, expect, it } from 'vitest';

import { landingAfterSignIn, launchPath, returnIsOver } from './returnRules';

const link = (path: string | null, queryParams = {}) => ({ scheme: 'https', hostname: 'meshfolk.example', path, queryParams });

describe('the link that started the app', () => {
  it('keeps a code and a signed-in route, with its query', () => {
    expect(launchPath(link('c/AbC123'))).toBe('/c/AbC123');
    expect(launchPath(link('inbox', { segment: 'requests' }))).toBe('/inbox?segment=requests');
    // Expo Go, and the app's own scheme.
    expect(launchPath({ scheme: 'exp', hostname: null, path: 'c/AbC123', queryParams: {} })).toBe('/c/AbC123');
    expect(launchPath({ scheme: 'meshfolk', hostname: 'chat', path: 'x1', queryParams: {} })).toBe('/chat/x1');
  });
  it('keeps nothing else: the start, the way in, pages that are open to everyone', () => {
    for (const path of [null, '', 'sign-in', 'email', 'name', 'terms', 'help/rules', 'c/']) expect(launchPath(link(path))).toBeNull();
  });
});

describe('after signing in', () => {
  it('lands on the route the link opened, once the person is in', () => {
    expect(landingAfterSignIn('ready', '/chat/x1')).toBe('/chat/x1');
    for (const status of ['loading', 'signedOut', 'needsOnboarding', 'suspended', 'error'] as const) {
      expect(landingAfterSignIn(status, '/chat/x1')).toBeNull();
    }
    expect(landingAfterSignIn('ready', null)).toBeNull();
  });
  it('leaves a code to its own page', () => {
    expect(landingAfterSignIn('ready', '/c/AbC123')).toBeNull();
  });
});

describe('the route is used once', () => {
  it('over when the person stands on it, whatever its query', () => {
    expect(returnIsOver('ready', '/inbox', '/inbox?segment=requests')).toBe(true);
    expect(returnIsOver('ready', '/network', '/inbox?segment=requests')).toBe(false);
  });
  it('not while they are still signing in', () => {
    expect(returnIsOver('signedOut', '/email', '/chat/x1')).toBe(false);
    expect(returnIsOver('signedOut', '/chat/x1', '/chat/x1')).toBe(false);
    expect(returnIsOver('loading', '/chat/x1', '/chat/x1')).toBe(false);
  });
  it('over for a new account, which goes on to Meet', () => {
    expect(returnIsOver('needsOnboarding', '/name', '/chat/x1')).toBe(true);
  });
  it('a code: over on its page with or without an account, and not before', () => {
    expect(returnIsOver('signedOut', '/c/AbC123', '/c/AbC123')).toBe(true);
    expect(returnIsOver('needsOnboarding', '/c/AbC123', '/c/AbC123')).toBe(true);
    expect(returnIsOver('needsOnboarding', '/name', '/c/AbC123')).toBe(false);
    expect(returnIsOver('signedOut', '/sign-in', '/c/AbC123')).toBe(false);
  });
});
