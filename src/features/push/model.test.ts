import { describe, expect, it } from 'vitest';

import { hasFirebase, isCalmPlace, pushData, sessionIdOf, showsWhileOpen, tapTarget } from './model';

const chat = '/chat/6f1c2a34-0000-4000-8000-000000000001';

describe('a tap on a push', () => {
  it('opens the chat, or the Requests side of the Inbox', () => {
    expect(tapTarget({ kind: 'message', path: chat })).toBe(chat);
    expect(tapTarget({ kind: 'link_ask', path: '/inbox' })).toBe('/inbox?segment=requests');
    expect(tapTarget({ kind: 'link_yes', path: '/network' })).toBe('/network');
  });

  it('goes nowhere for what is not ours, or leads out of the app', () => {
    for (const data of [null, 'x', {}, { path: chat }, { kind: 'message', path: 7 }, { kind: 'message', path: 'https://example.com' }, { kind: 'message', path: '/c/abc' }]) {
      expect(tapTarget(data)).toBeNull();
      expect(pushData(data)).toBeNull();
    }
  });
});

describe('a push while the app is open', () => {
  it('shows its banner, but not for what is in front', () => {
    expect(showsWhileOpen({ kind: 'message', path: chat }, '/network')).toBe(true);
    expect(showsWhileOpen({ kind: 'message', path: chat }, chat)).toBe(false);
    expect(showsWhileOpen({ kind: 'intro_request', path: '/inbox' }, '/inbox')).toBe(false);
    expect(showsWhileOpen({ kind: 'intro_request', path: '/inbox' }, chat)).toBe(true);
  });

  it('leaves someone who scanned my code, or said yes to me, to the popup, and what is not ours alone', () => {
    expect(showsWhileOpen({ kind: 'link_ask', path: '/inbox' }, '/network')).toBe(false);
    expect(showsWhileOpen({ kind: 'link_yes', path: '/network' }, chat)).toBe(false);
    expect(showsWhileOpen({}, '/network')).toBe(false);
  });
});

describe('our question', () => {
  it('comes on a tab, not over the camera, a chat or a form', () => {
    for (const path of ['/network', '/network/people', '/meet', '/inbox']) expect(isCalmPlace(path)).toBe(true);
    for (const path of ['/meet/scan', chat, '/profile', '/settings', '/c/abc', '/']) expect(isCalmPlace(path)).toBe(false);
  });
});

describe('sessionIdOf', () => {
  const token = (claims: object) => `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.s`;

  it('tells one sign-in from another', () => {
    expect(sessionIdOf(token({ session_id: 'one', name: 'Zoë' }))).toBe('one');
    expect(sessionIdOf(token({ sub: 'me' }))).toBeNull();
    expect(sessionIdOf('not a token')).toBeNull();
    expect(sessionIdOf(undefined)).toBeNull();
  });
});

describe('an Android build', () => {
  it('can be reached only with its Firebase file inside', () => {
    const built = (android: object) => JSON.stringify({ name: 'meshfolk', android });
    expect(hasFirebase(built({ package: 'x', googleServicesFile: '/build/google-services.json' }))).toBe(true);
    expect(hasFirebase(built({ package: 'x' }))).toBe(false);
    for (const odd of [undefined, null, '', 'not json', '{}', 'null']) expect(hasFirebase(odd)).toBe(false);
  });
});
