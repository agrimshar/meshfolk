import { describe, expect, it } from 'vitest';

import { isRetryable, isUnexpected } from '../errors';
import { createContext, type MeshfolkClient, toApiError } from './context';

const of = (status: number, error: { message?: string; code?: string } = {}) => toApiError(error, status);

describe('a failed response', () => {
  it('has the code our functions raise, whatever the status', () => {
    expect(of(400, { message: 'ask_open', code: 'P0001' }).code).toBe('ask_open');
    expect(of(401, { message: 'JWT expired', code: 'PGRST301' }).code).toBe('unauthenticated');
    expect(of(403, { code: '42501' }).code).toBe('not_allowed');
    expect(of(400, { code: '22P02' }).code).toBe('invalid_input');
  });

  it('an answer that came too late is a not_allowed with a hint, which older builds never read', () => {
    const late = { message: 'not_allowed', code: 'P0001', hint: 'too_late' };
    expect(toApiError(late, 400).code).toBe('too_late');
    expect(toApiError({ ...late, hint: null }, 400).code).toBe('not_allowed');
    expect(toApiError({ ...late, message: 'ask_open' }, 400).code).toBe('ask_open');
  });

  it('a 4xx nobody knows here (a newer server) is refused: never retried, but written down', () => {
    for (const status of [400, 402, 404, 406, 409, 410, 413, 422, 451]) {
      const error = of(status, { message: 'ask_paused', code: 'P0001' });
      expect(error).toMatchObject({ code: 'refused', status });
      expect(isRetryable(error)).toBe(false);
      expect(isUnexpected(error)).toBe(true);
    }
  });

  it('only 5xx, 408, 429 and no response are worth another try', () => {
    for (const status of [500, 502, 503, 504, 520, 408, 429]) {
      expect(of(status)).toMatchObject({ code: 'unknown', status });
      expect(isRetryable(of(status))).toBe(true);
    }
    expect(of(0, { message: 'TypeError: Failed to fetch' }).code).toBe('network');
    expect(isRetryable(of(0))).toBe(true);
    // The word "network" in a message says nothing about the connection.
    expect(of(400, { message: 'not in your network' }).code).toBe('refused');
  });
});

describe('my session', () => {
  const session = { user: { id: 'me' } };
  const context = (getSession: () => Promise<unknown>, renewed?: () => Promise<void>) =>
    createContext({ auth: { getSession } } as unknown as MeshfolkClient, renewed);

  it('waits for a token that works; without one there is no connection for now, and nobody is signed out', async () => {
    const order: string[] = [];
    const read = async () => (order.push('read'), { data: { session } });
    expect(await context(read, async () => void order.push('renewed')).myUserId()).toBe('me');
    expect(order).toEqual(['renewed', 'read']);
    await expect(context(read, () => Promise.reject(new Error('no token'))).session()).rejects.toMatchObject({ code: 'network' });
    await expect(context(() => Promise.reject(new Error('locked'))).session()).rejects.toMatchObject({ code: 'network' });
  });

  it('nobody signed in is unauthenticated', async () => {
    await expect(context(async () => ({ data: { session: null } })).session()).rejects.toMatchObject({ code: 'unauthenticated' });
  });
});
