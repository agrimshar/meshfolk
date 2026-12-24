import { describe, expect, it } from 'vitest';

import { queryKeys } from '../queryKeys';
import { isKept, parseCached } from './cached.ts';

const ID = '7a0c3f0e-6d3b-4c43-9a1e-2f4b1c9d8e7f';
const NOW = '2026-12-24T10:00:00.123456+00:00';
const met = {
  id: ID, first_name: 'Sam', avatar: 1, kind: 'met', tags: ['figma'], connected_at: NOW, bio: null,
  introduced_by_name: null, intro_conversation_id: null, can_introduce: true, note: null,
};
const chat = { id: ID, kind: 'direct', created_at: NOW, can_send: true, me: { role: 'member', read_at: null, muted: false, left_at: null }, members: [] };
const line = { id: 1, conversation_id: ID, sender_id: null, kind: 'system', body: 'Priya left', client_id: null, created_at: NOW };
const ok = (data: unknown) => ({ status: 'ok', data });

/**
 * The smallest saved row for each query key. A new key needs one here and a line in cached.ts.
 * tests/backend/contract.test.ts checks the same lines with full answers from the server.
 */
const ROWS: Partial<Record<keyof typeof queryKeys, { key: readonly unknown[]; data: unknown }>> = {
  myProfile: { key: queryKeys.myProfile(ID), data: null },
  network: { key: queryKeys.network, data: [] },
  profile: { key: queryKeys.profile(ID), data: met },
  story: { key: queryKeys.story(ID), data: [{ kind: 'met', at: NOW, person: null, how: 'scan' }] },
  linkAsks: { key: queryKeys.linkAsks, data: [{ id: ID, first_name: 'Nora', avatar: 2, asked_at: NOW }] },
  myLinkAsk: { key: queryKeys.myLinkAsk('token'), data: { status: 'asked', asked_at: NOW, closes_at: NOW } },
  inbox: { key: queryKeys.inbox, data: [] },
  pastRequests: { key: queryKeys.pastRequests, data: [] },
  inboxIntroductions: { key: queryKeys.inboxIntroductions, data: [] },
  introductions: { key: queryKeys.introductions, data: { introductions: [], threads: [{ a: ID, b: ID }] } },
  openThanks: { key: queryKeys.openThanks, data: [] },
  keptAsks: { key: queryKeys.keptAsks, data: [] },
  vouchCandidates: { key: queryKeys.vouchCandidates(ID), data: [] },
  chats: { key: queryKeys.chats, data: [] },
  conversation: { key: queryKeys.conversation(ID), data: chat },
  // JSON turns the first page's undefined param into null.
  messages: { key: queryKeys.messages(ID), data: { pages: [[line], []], pageParams: [null, 1] } },
  blocked: { key: queryKeys.blocked, data: [] },
  notificationSettings: { key: queryKeys.notificationSettings, data: { introductions: true, messages: true, reminders: false, paused_until: null } },
  askStatus: { key: queryKeys.askStatus, data: { open_count: 0, open_limit: 5, daily_count: 0, daily_limit: 10, daily_free_at: null, mutuals: [] } },
  askTopics: { key: queryKeys.askTopics(ID), data: ['figma'] },
  versions: { key: queryKeys.versions, data: { network: { version: 'a1', at: 1 }, chats: null, inbox: null, profile: null } },
};

/** What is never kept on the device: my live code, the next step, and what answers words as they are typed. */
const OFF_THE_DEVICE: [key: readonly unknown[], data: unknown][] = [
  [queryKeys.qrToken, { token: 'x', expiresAt: 1 }],
  [queryKeys.nextStep, { kind: 'met', ref: '2026-12-23', people: [] }],
  [queryKeys.search('design', []), { tags: [], direct: [], through: [] }],
  [queryKeys.searchAiTags('design'), ok(['figma'])],
  [queryKeys.introDraft(ID, 'design'), ok('Hi Sam')],
  [queryKeys.vouchDraft(ID, ID), { status: 'unavailable' }],
  [queryKeys.bioTags('I draw'), ok(['figma'])],
  [queryKeys.suggestedAsks(ID, ['figma']), ok(['A logo review'])],
];

/** The first word of every key; the "all of these" keys share theirs with one above. */
function firstWords(): string[] {
  return [...new Set(Object.values(queryKeys).map((k) => String((typeof k === 'function' ? (k as (...a: unknown[]) => readonly unknown[])('x', []) : k)[0])))].sort();
}

describe('parseCached', () => {
  it('knows every query key (add a row above and a line in src/lib/contract/cached.ts)', () => {
    const known = new Set([...Object.values(ROWS).map((row) => row.key), ...OFF_THE_DEVICE.map(([key]) => key)].map((key) => String(key[0])));
    expect(firstWords().filter((word) => !known.has(word))).toEqual([]);
  });

  it.each(Object.entries(ROWS))('%s: keeps a good row as saved, drops a broken one', (_name, { key, data }) => {
    expect(isKept(key)).toBe(true);
    const saved: unknown = JSON.parse(JSON.stringify(data));
    expect(parseCached(key, saved)).toBe(saved);
    for (const broken of [undefined, 'x', 7, [{}], { status: 'ok' }, { pages: [[{}]], pageParams: [null] }]) {
      expect(parseCached(key, broken)).toBeUndefined();
    }
  });

  it('drops a row that lacks a field this version reads', () => {
    const { can_introduce: _, ...older } = met;
    expect(parseCached(queryKeys.profile(ID), older)).toBeUndefined();
  });

  it('keeps a row with fields this version does not know (a rollback)', () => {
    const newer = { ...met, last_seen_at: NOW };
    expect(parseCached(queryKeys.profile(ID), newer)).toBe(newer);
  });

  it('keeps "no profile yet" (null), which is not the same as dropped', () => {
    expect(parseCached(queryKeys.myProfile(ID), null)).toBeNull();
    expect(parseCached(queryKeys.network, null)).toBeUndefined();
  });

  it.each(OFF_THE_DEVICE)('%j is neither saved nor read back', (key, data) => {
    expect(isKept(key)).toBe(false);
    expect(parseCached(key, data)).toBeUndefined();
  });

  it('never keeps a key nobody described', () => {
    for (const key of [['constructor'], []]) {
      expect(isKept(key)).toBe(false);
      expect(parseCached(key, {})).toBeUndefined();
    }
  });
});
