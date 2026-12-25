// The api against a fake client: what happens to each kind of answer before a hook sees it.
import { createClient } from '@supabase/supabase-js';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, configureContract, type ContractBreak, createApi, type MeshfolkClient } from './api';

const ID = '7a0c3f0e-6d3b-4c43-9a1e-2f4b1c9d8e7f';
const NOW = '2026-12-24T10:00:00+00:00';
const blocked = { id: ID, first_name: 'Sam', avatar: 1, blocked_at: NOW };

/** An api whose every call gets this response. */
function answering(response: { data?: unknown; error?: unknown; status?: number }) {
  const answer = { data: null, error: null, status: 200, ...response };
  return createApi({
    rpc: async () => answer,
    functions: { invoke: async () => answer },
  } as unknown as MeshfolkClient);
}

async function thrown(call: Promise<unknown>): Promise<ApiError> {
  const error = await call.then(() => undefined, (e: unknown) => e);
  expect(error).toBeInstanceOf(ApiError);
  return error as ApiError;
}

function production() {
  const report = vi.fn<(found: ContractBreak) => void>();
  configureContract({ onBreak: 'report', report });
  return report;
}

afterEach(() => configureContract({ onBreak: 'throw', unknownFields: 'drop', report: null }));

describe('an answer that fits', () => {
  it('comes through, without fields this version does not know (a newer server)', async () => {
    const api = answering({ data: [{ ...blocked, reason: 'spam' }] });
    expect(await api.getBlocked()).toEqual([blocked]);
  });

  it('a scan: the flat answer is split into what it did and the contact', async () => {
    const contact = { id: ID, first_name: 'Sam', avatar: 1, bio: null, tags: ['figma'], connected_at: NOW };
    const rest = { outcome: 'already', met_again: true, last_met_at: NOW };
    const api = answering({ data: { ...contact, ...rest } });
    expect(await api.redeemQrToken('token')).toEqual({ ...rest, contact });
  });
});

describe('an answer that does not fit', () => {
  const data = [{ ...blocked, first_name: null }, { ...blocked, blocked_at: 'Sam yesterday' }];

  it('development and tests: throws unknown, and the cause says where', async () => {
    const error = await thrown(answering({ data }).getBlocked());
    expect(error.code).toBe('unknown');
    expect((error.cause as Error).message).toBe(
      'get_blocked does not match its schema in src/lib/contract. [0].first_name: expected text, got null; [1].blocked_at: expected a time, got text',
    );
  });

  it('production: the answer still comes through, and one report says where, never what', async () => {
    const report = production();
    const api = answering({ data });
    expect(await api.getBlocked()).toEqual(data);
    expect(await api.getBlocked()).toEqual(data);
    expect(report).toHaveBeenCalledTimes(1);
    expect(report).toHaveBeenCalledWith({
      answer: 'get_blocked',
      issues: [
        { path: '[0].first_name', expected: 'text', got: 'null' },
        { path: '[1].blocked_at', expected: 'a time', got: 'text' },
      ],
    });
  });

  it('the backend tests: a field nobody wrote down is refused too', async () => {
    configureContract({ unknownFields: 'refuse' });
    const error = await thrown(answering({ data: [{ ...blocked, blocked_by: 'Priya' }] }).getBlocked());
    expect((error.cause as Error).message).toContain('[0].blocked_by: expected no such field, got text');
    expect(await answering({ data: [blocked] }).getBlocked()).toEqual([blocked]);
  });
});

describe('AI answers', () => {
  it('gives the data of a good answer', async () => {
    expect(await answering({ data: { status: 'ok', bio: 'I draw.', tags: ['figma'] } }).ai.bioFromSpeech('um')).toEqual({
      status: 'ok',
      data: { bio: 'I draw.', tags: ['figma'] },
    });
    expect(await answering({ data: { status: 'unavailable' } }).ai.tagsFromBio('x')).toEqual({ status: 'unavailable' });
  });

  it('production: a wrong answer is unavailable, never passed on, and reported', async () => {
    const report = production();
    expect(await answering({ data: { status: 'ok', tags: 'figma' } }).ai.tagsFromBio('x')).toEqual({ status: 'unavailable' });
    expect(report.mock.calls[0][0].answer).toBe('ai.tags_from_bio');
  });

  it("says that the person allowed AI, for the two actions that run before their profile keeps it", async () => {
    const invoke = vi.fn(async (_name: string, _options: { body: object }) => ({ data: { status: 'unavailable' }, error: null }));
    const { ai } = createApi({ functions: { invoke } } as unknown as MeshfolkClient);
    await ai.tagsFromBio('I draw', { consent: true });
    await ai.bioFromSpeech('um I draw', { consent: true });
    await ai.tagsFromBio('I draw');
    expect(invoke.mock.calls.map(([, { body }]) => JSON.parse(JSON.stringify(body)))).toEqual([
      { action: 'tags_from_bio', sentence: 'I draw', p_consent: true },
      { action: 'bio_from_speech', transcript: 'um I draw', p_consent: true },
      { action: 'tags_from_bio', sentence: 'I draw' },
    ]);
  });

  it('only a missing session or bad input is an error', async () => {
    const failing = (status: number) => answering({ error: { context: { status } } }).ai.tagsFromAsk('x');
    expect((await thrown(failing(401))).code).toBe('unauthenticated');
    expect((await thrown(failing(400))).code).toBe('invalid_input');
    expect(await failing(500)).toEqual({ status: 'unavailable' });
  });
});

it('a failed call throws the server\'s code (every code: api/context.test.ts)', async () => {
  const error = { message: 'ask_cooldown', code: 'P0001' };
  expect((await thrown(answering({ error, status: 400 }).getInbox())).code).toBe('ask_cooldown');
});

it('a search nobody waits for any more is dropped on its way, both halves of it', async () => {
  const sent: AbortSignal[] = [];
  const held = (_: unknown, init?: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      sent.push(init!.signal!);
      init!.signal!.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
  const { ai, searchNetwork } = createApi(createClient('http://localhost', 'key', { global: { fetch: held } }) as MeshfolkClient);
  const leaving = new AbortController();
  const calls = [searchNetwork({ text: 'design' }, leaving), ai.tagsFromAsk('design', leaving)];
  await vi.waitFor(() => expect(sent).toHaveLength(2));
  leaving.abort();
  expect((await thrown(calls[0])).code).toBe('network');
  expect(await calls[1]).toEqual({ status: 'unavailable' });
  expect(sent.map((signal) => signal.aborted)).toEqual([true, true]);
});
