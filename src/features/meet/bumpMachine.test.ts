import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BumpResult } from '@/lib/api.types';

import { ARM_MS, createBumpMachine, FIND_MS, LISTEN_DELAY_MS, POLL_MS, SIGN_MS, SIGN_POLL_MS, type BumpStage } from './bumpMachine';

const waiting: BumpResult = { outcome: 'waiting' };
const unclear: BumpResult = { outcome: 'waiting', unclear: true };
const proposal: BumpResult = { outcome: 'confirm', pair_id: 'pair', sign: { scene: 3, number: 47 } };
const contact = { id: 'p', first_name: 'Priya', avatar: 2, bio: null, tags: [], connected_at: '2026-12-06' };
const met = { outcome: 'connected', contact, met_again: false, last_met_at: null } as BumpResult;

/** One phone. `answer` is what the server says next; `jolt` is the sensor. */
function phone() {
  const seen: BumpStage[] = [];
  const calls: string[] = [];
  const buzzes: string[] = [];
  let sensor: (() => void) | null = null;
  let news: (() => void) | null = null;
  const server = { connect: waiting as BumpResult | Error, status: waiting as BumpResult | Error, confirm: proposal as BumpResult | Error };
  const say = (name: keyof typeof server) => async () => {
    calls.push(name);
    const answer = server[name];
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const showed: unknown[] = [];
  const machine = createBumpMachine({
    connect: say('connect'),
    status: say('status'),
    confirm: async (_id, yes) => {
      calls.push(yes ? 'yes' : 'no');
      if (server.confirm instanceof Error) throw server.confirm;
      return server.confirm;
    },
    errorCode: (e) => (e as Error).message as 'network',
    listen: (jolt) => {
      sensor = jolt;
      return () => (sensor = null);
    },
    onNews: (run) => {
      news = run;
      return () => (news = null);
    },
    buzz: (kind) => buzzes.push(kind),
    play: () => undefined,
    met: (result) => showed.push(result),
    now: () => Date.now(),
    changed: (stage) => seen.push(stage),
  });
  machine.setOnScreen(true);
  return { machine, server, seen, calls, buzzes, showed, jolt: () => sensor?.(), news: () => news?.(), listening: () => sensor !== null };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** Armed, jolted, and the server found the other phone. */
async function atSign() {
  const p = phone();
  p.server.connect = proposal;
  p.server.status = proposal;
  p.machine.press();
  await pass(LISTEN_DELAY_MS);
  p.jolt();
  await pass(0);
  return p;
}

beforeEach(() => vi.useFakeTimers({ now: 1_000_000 }));
afterEach(() => vi.useRealTimers());

describe('a bump', () => {
  it('listens only after its own arming haptic, and rests after 10 seconds with no word', async () => {
    const p = phone();
    p.machine.press();
    expect(p.listening()).toBe(false);
    await pass(LISTEN_DELAY_MS);
    expect(p.listening()).toBe(true);
    await pass(ARM_MS);
    expect([p.listening(), p.seen, p.calls]).toEqual([false, ['armed', 'idle'], []]);
  });
  it('a second press puts it down', () => {
    const p = phone();
    p.machine.press();
    p.machine.press();
    expect(p.seen).toEqual(['armed', 'idle']);
  });
  it('nobody there: it asks a few times, then one line', async () => {
    const p = phone();
    p.machine.press();
    await pass(LISTEN_DELAY_MS);
    p.jolt();
    await pass(FIND_MS);
    expect(p.seen).toEqual(['armed', 'finding', 'miss']);
    expect(p.calls).toEqual(['connect', ...POLL_MS.map(() => 'status')]);
    expect(p.buzzes).toEqual(['light', 'heavy', 'light']);
  });
  it('more than two phones at once: the line sends me to the code, and the next bump starts clean', async () => {
    const p = phone();
    p.server.status = unclear;
    p.machine.press();
    await pass(LISTEN_DELAY_MS);
    p.jolt();
    await pass(FIND_MS);
    expect(p.seen.at(-1)).toBe('unclear');
    p.server.status = waiting;
    p.machine.press();
    await pass(LISTEN_DELAY_MS);
    p.jolt();
    await pass(FIND_MS);
    expect(p.seen.at(-1)).toBe('miss');
  });
  it('more than two phones at once: the wrong one ends as unclear too, and a right one still connects', async () => {
    const wrong = await atSign();
    wrong.server.status = unclear;
    await pass(SIGN_POLL_MS);
    expect(wrong.seen.at(-1)).toBe('unclear');
    const right = phone();
    right.server.connect = unclear;
    right.server.status = proposal;
    right.machine.press();
    await pass(LISTEN_DELAY_MS);
    right.jolt();
    await pass(POLL_MS[0]);
    expect(right.seen.at(-1)).toBe('sign');
  });
  it('too many bumps', async () => {
    const p = phone();
    p.server.connect = new Error('rate_limited');
    p.machine.press();
    await pass(LISTEN_DELAY_MS);
    p.jolt();
    await pass(0);
    expect(p.seen.at(-1)).toBe('limited');
  });
});

describe('"Same on both phones?"', () => {
  it('connects only after both said yes', async () => {
    const p = await atSign();
    expect([p.seen.at(-1), p.showed]).toEqual(['sign', []]);
    p.machine.answer(true);
    await pass(SIGN_POLL_MS);
    expect([p.seen.at(-1), p.showed]).toEqual(['agreed', []]);
    p.server.status = met;
    await pass(SIGN_POLL_MS);
    expect([p.seen.at(-1), p.showed]).toEqual(['idle', [met]]);
  });
  it('the second yes connects at once, and the notification makes the first phone ask at once', async () => {
    const second = await atSign();
    second.server.confirm = met;
    second.machine.answer(true);
    await pass(0);
    expect(second.showed).toEqual([met]);
    const first = await atSign();
    first.machine.answer(true);
    await pass(0);
    first.server.status = met;
    first.news();
    await pass(0);
    expect(first.showed).toEqual([met]);
  });
  it('a match found by asking shows the picture too', async () => {
    const p = phone();
    p.machine.press();
    await pass(LISTEN_DELAY_MS);
    p.jolt();
    await pass(0);
    p.server.status = proposal;
    await pass(POLL_MS[0]);
    expect(p.seen.at(-1)).toBe('sign');
  });
  it('"Different" ends it on both phones, with the words of any other miss', async () => {
    const mine = await atSign();
    mine.machine.answer(false);
    expect([mine.calls.at(-1), mine.seen.at(-1)]).toEqual(['no', 'miss']);
    const theirs = await atSign();
    theirs.machine.answer(true);
    theirs.server.status = waiting;
    await pass(SIGN_POLL_MS);
    expect(theirs.seen.at(-1)).toBe('miss');
  });
  it('my own yes can be taken back while the other phone has not said it', async () => {
    const p = await atSign();
    p.machine.answer(true);
    await pass(0);
    p.machine.answer(true);
    expect(p.calls.filter((c) => c === 'yes')).toHaveLength(1);
    p.machine.answer(false);
    expect([p.calls.at(-1), p.seen.at(-1), p.showed]).toEqual(['no', 'miss', []]);
  });
  it('30 seconds without two yeses: "That took too long", whichever clock ends it first', async () => {
    const mine = await atSign();
    await pass(SIGN_MS);
    expect(mine.seen.at(-1)).toBe('late');
    const servers = await atSign();
    await pass(28_000);
    servers.server.status = waiting;
    await pass(SIGN_POLL_MS);
    expect(servers.seen.at(-1)).toBe('late');
  });
  it('a yes that did not reach the server can be pressed again', async () => {
    const p = await atSign();
    p.server.confirm = new Error('network');
    p.machine.answer(true);
    await pass(0);
    expect(p.seen.slice(-2)).toEqual(['agreed', 'sign']);
  });
  it('goes on while the app is away, and ends without a line', async () => {
    const p = await atSign();
    p.machine.setForeground(false);
    expect(p.seen.at(-1)).toBe('sign');
    await pass(SIGN_MS);
    expect(p.seen.at(-1)).toBe('idle');
  });
});
