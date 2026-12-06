import { describe, expect, it } from 'vitest';

import { mayRestore, ownerChanged, storedSessionUser } from './cacheOwner';

const A = '3f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f';
const B = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';

function jwt(claims: object): string {
  const part = (o: object) => btoa(JSON.stringify(o)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return `${part({ alg: 'HS256' })}.${part(claims)}.signature`;
}

describe('who is signed in, read from the stored session', () => {
  it('reads the user id auth-js stores with the session', () => {
    expect(storedSessionUser(JSON.stringify({ access_token: 'x', user: { id: A } }))).toBe(A);
  });
  it('falls back to the token subject', () => {
    expect(storedSessionUser(JSON.stringify({ access_token: jwt({ sub: B }) }))).toBe(B);
  });
  it('is null for no session or anything else', () => {
    for (const raw of [null, undefined, '', 'not json', 'null', '{}', JSON.stringify({ access_token: 'a.b.c' })]) {
      expect(storedSessionUser(raw)).toBeNull();
    }
  });
});

describe('the cache belongs to one person', () => {
  it('is restored only for the person whose session is stored now', () => {
    expect(mayRestore(A, A)).toBe(true);
    expect(mayRestore(A, B)).toBe(false); // another person's session replaced it
    expect(mayRestore(A, null)).toBe(false); // the session was removed
    expect(mayRestore(undefined, A)).toBe(false); // a cache saved without an owner
    expect(mayRestore(null, null)).toBe(false);
  });
  it('is dropped when a different person signs in, not when the session is only missing', () => {
    expect(ownerChanged(A, B)).toBe(true);
    expect(ownerChanged(A, A)).toBe(false);
    expect(ownerChanged(null, A)).toBe(false);
    expect(ownerChanged(A, null)).toBe(false);
  });
});
