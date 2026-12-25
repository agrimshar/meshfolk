import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createLineWatch } from './lineWatch';

/** The world: does a call get an answer, does the question, and does anybody look? */
const world = { call: true, question: true as boolean | 'silence', resting: false, asked: 0 };

function setUp() {
  Object.assign(world, { call: true, question: true, resting: false, asked: 0 });
  const line = createLineWatch({
    ask: (signal) => {
      world.asked += 1;
      if (world.question === true) return Promise.resolve();
      if (world.question === false) return Promise.reject(new TypeError('Failed to fetch'));
      return new Promise((_, reject) => signal.addEventListener('abort', () => reject(new Error('aborted'))));
    },
    resting: () => world.resting,
  });
  const told: boolean[] = [];
  line.watch((good) => told.push(good));
  const network = line.over(async () => {
    if (!world.call) throw new TypeError('Failed to fetch');
    return new Response('{}');
  });
  const call = (signal?: AbortSignal) => network('https://server.example', { signal }).then(() => 'answer', () => 'none');
  return { line, told, call };
}
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe('a line that carries nothing', () => {
  it('is noticed after one call without an answer, and again when it is back', async () => {
    const { told, call } = setUp();
    Object.assign(world, { call: false, question: false });
    expect(await call()).toBe('none');
    await pass(0);
    expect(told).toEqual([false]);
    await pass(20_000);
    expect(world.asked).toBe(5); // at once, then every 5 seconds
    world.question = true;
    await pass(5_000);
    expect(told).toEqual([false, true]);
    await pass(60_000);
    expect(world.asked).toBe(6); // a good line is asked nothing
  });

  it('counts silence as no answer', async () => {
    const { told, call } = setUp();
    Object.assign(world, { call: false, question: 'silence' });
    await call();
    await pass(7_900);
    expect(told).toEqual([]);
    await pass(200);
    expect(told).toEqual([false]);
  });

  it('is asked at once on another network, though a question still hangs on the old one', async () => {
    const { line, told, call } = setUp();
    Object.assign(world, { call: false, question: false });
    await call();
    await pass(0);
    world.question = 'silence';
    await pass(5_100); // the next question is on its way, and hangs
    const asked = world.asked;
    world.question = true;
    line.wake();
    await pass(0);
    expect(world.asked).toBe(asked + 1);
    expect(told).toEqual([false, true]);
    await pass(60_000); // the old question's end changes nothing
    expect(told).toEqual([false, true]);
    expect(world.asked).toBe(asked + 1);
  });

  it('is good again with any answer to any call', async () => {
    const { told, call } = setUp();
    Object.assign(world, { call: false, question: false });
    await call();
    await pass(0);
    world.call = true;
    expect(await call()).toBe('answer');
    expect(told).toEqual([false, true]);
    // An answer that comes while the question waits counts for more than its silence.
    Object.assign(world, { call: false, question: 'silence' });
    await call();
    world.call = true;
    await call();
    await pass(10_000);
    expect(told).toEqual([false, true]);
  });
});

describe('what says nothing about the line', () => {
  it('one call that failed while the server answers', async () => {
    const { told, call } = setUp();
    world.call = false;
    await call();
    await pass(60_000);
    expect([told, world.asked]).toEqual([[], 1]);
  });

  it('a call that its caller gave up', async () => {
    const { call } = setUp();
    world.call = false;
    const caller = new AbortController();
    caller.abort();
    await call(caller.signal);
    expect(world.asked).toBe(0);
  });
});

it('asks nothing while nobody looks, and at once when somebody does', async () => {
  const { line, told, call } = setUp();
  Object.assign(world, { call: false, question: false });
  await call();
  await pass(0);
  Object.assign(world, { resting: true, question: true });
  await pass(600_000);
  expect(world.asked).toBe(1);
  world.resting = false;
  line.wake();
  await pass(0);
  expect(told).toEqual([false, true]);
});
