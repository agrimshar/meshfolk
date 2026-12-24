import { describe, expect, it } from 'vitest';

import {
  byTime,
  isTooOld,
  itemId,
  itemsFromOldCache,
  mergeQueue,
  readQueue,
  reviveItem,
  writeQueue,
  type QueueItem,
} from './savedQueue';

const ME = 'me';
const DAY = 24 * 60 * 60 * 1000;

function message(client_id: string, at = 1000, extra: Partial<QueueItem> = {}): QueueItem {
  const variables = { conversation_id: 'chat', body: `text ${client_id}`, client_id, sent_at: '2026-12-01T10:00:00Z' };
  return { id: itemId('send_message', variables, at), action: 'send_message', variables, at, state: 'waiting', ...extra };
}

describe('the saved queue', () => {
  it('reads back what it wrote, and keeps nothing when empty', () => {
    const items = [message('a'), message('b', 2000, { state: 'failed', code: 'network', scope: 's' })];
    expect(readQueue(writeQueue(ME, items))).toEqual({ owner: ME, items, damaged: 0 });
    expect(writeQueue(ME, [])).toBeNull();
    expect(readQueue(null)).toBeNull();
  });

  it('leaves out and counts what a screen could not show', () => {
    const noBody = { ...message('b'), variables: { conversation_id: 'chat', client_id: 'b', sent_at: 'x' } };
    const raw = JSON.stringify({ v: 1, owner: ME, items: [message('a'), noBody, null, { id: 'x' }] });
    expect(readQueue(raw)).toEqual({ owner: ME, items: [message('a')], damaged: 3 });
    expect(readQueue('not json')).toEqual({ owner: '', items: [], damaged: 1 });
    expect(readQueue('{"v":1}')).toMatchObject({ owner: '', damaged: 1 });
  });

  it('reads a newer version and keeps the actions this build does not know', () => {
    const later = { ...message('n'), action: 'save_note', id: 'save_note:1', variables: { note: 'x' } };
    const saved = readQueue(JSON.stringify({ v: 9, owner: ME, items: [message('a'), later] }));
    expect(saved?.items).toHaveLength(2);
    // 'a' was held in memory and has been sent; the other never was.
    expect(mergeQueue(saved, [], ME, new Set([message('a').id]))).toEqual([later]);
  });

  it("keeps another tab's items and never another person's", () => {
    const saved = { owner: ME, items: [message('theirs', 1)] };
    expect(mergeQueue(saved, [message('mine', 2)], ME, new Set()).map((i) => i.id)).toEqual(['send_message:theirs', 'send_message:mine']);
    expect(mergeQueue(saved, [message('mine', 2)], 'other', new Set())).toEqual([message('mine', 2)]);
  });

  it('has one item for each message and each answer, the later one, oldest first', () => {
    const list = byTime([message('b', 5), message('a', 1), message('b', 6)]);
    expect(list.map((i) => i.at)).toEqual([1, 6]);
    expect(itemId('respond_to_intro', { request_id: 'r', accept: true }, 7)).toBe('respond_to_intro:r');
    expect(itemId('help_directly', { request_id: 'r' }, 7)).toBe('help_directly:r');
    expect(itemId('set_note', { contact_id: 'c', body: '' }, 7)).toBe('set_note:c');
    expect(itemId('something', {}, 7)).toBe('something:7');
  });
});

describe('an item that waited', () => {
  it('is sent by itself within 7 days, and comes back as not sent after that', () => {
    const item = message('a', 0);
    expect(reviveItem(item, 7 * DAY)).toBe(item);
    expect(reviveItem(item, 7 * DAY + 1)).toEqual({ ...item, state: 'failed', code: 'too_old' });
  });
  it('can have its own limit, or none', () => {
    expect(isTooOld(0, 2 * DAY, 1)).toBe(true);
    expect(isTooOld(0, 900 * DAY, Infinity)).toBe(false);
  });
  it('that had failed already keeps its reason', () => {
    const failed = message('a', 0, { state: 'failed', code: 'network' });
    expect(reviveItem(failed, 90 * DAY)).toBe(failed);
  });
});

describe('the queue of builds up to 1.1.0, kept inside the query cache', () => {
  it('comes along: waiting, failed, and the order they were sent in', () => {
    const { variables } = message('a');
    const old = [
      { mutationKey: ['offline', 'send_message'], scope: { id: 'send-message' }, state: { status: 'pending', isPaused: true, variables, submittedAt: 5 } },
      { mutationKey: ['offline', 'send_message'], state: { status: 'error', error: { name: 'ApiError', code: 'unknown' }, variables, submittedAt: 6 } },
      { mutationKey: ['offline', 'pass_on_request'], state: { status: 'pending', variables: { request_id: 'r' }, submittedAt: 7 } },
      { mutationKey: ['other'], state: { status: 'pending', variables, submittedAt: 8 } },
      null,
    ];
    expect(itemsFromOldCache(old)).toEqual([
      { ...message('a', 5), scope: 'send-message' },
      { ...message('a', 6), state: 'failed', code: 'unknown' },
      { id: 'pass_on_request:r', action: 'pass_on_request', variables: { request_id: 'r' }, at: 7, state: 'waiting' },
    ]);
    expect(itemsFromOldCache(undefined)).toEqual([]);
  });
});
