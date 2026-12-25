// The code a person opened, from the page to the ask: what is used up once, and who may move whom.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const server = vi.hoisted(() => ({ claims: [] as string[], went: [] as string[], shown: [] as string[], ask: null as unknown }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: { getItem: async () => null, setItem: async () => undefined, removeItem: async () => undefined },
}));
vi.mock('@/lib/errors', () => ({ errorCode: (e: { code?: string }) => e.code ?? 'unknown' }));
vi.mock('@/lib/nav', () => ({
  nav: { replace: (to: string) => server.went.push(to), dismissTo: (to: string) => server.went.push(to) },
  routes: { meet: '/meet', connect: (token: string) => `/c/${token}` },
}));
vi.mock('./connected', () => ({ showAccepted: () => server.shown.push('accepted'), showRedeemResult: () => server.shown.push('known') }));
vi.mock('@/lib/backend', () => ({
  api: {
    myLinkAsk: async () => server.ask,
    claimQrToken: async (token: string) => {
      server.claims.push(token);
      if (token === 'gone') throw Object.assign(new Error('not_allowed'), { code: 'not_allowed' });
      return { claim: `claim-${token}`, expires_at: new Date(Date.now() + 30 * 60_000).toISOString() };
    },
  },
}));

const { appEvents } = await import('@/lib/events');
const { arrivalStore, claimCode, consumePendingConnect, forgetCode, noteLinkPage, pendingConnectStore } = await import('./pendingConnect');

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(server, { claims: [], went: [], shown: [], ask: null });
  noteLinkPage(null);
  pendingConnectStore.reset();
  arrivalStore.reset();
});

/** The app starts with a kept code, and `meanwhile` happens before the navigator is up. */
async function start(meanwhile: () => void = () => undefined) {
  const done = consumePendingConnect();
  await vi.advanceTimersByTimeAsync(100);
  meanwhile();
  await vi.advanceTimersByTimeAsync(1000);
  await done;
}

it('uses a code up once, however often the page asks', async () => {
  await Promise.all([claimCode('code', true), claimCode('code', true)]);
  expect(server.claims).toEqual(['code']);
  expect(pendingConnectStore.get()).toMatchObject({ token: 'code', claim: 'claim-code', joining: true, askedAt: null });
});

it('takes a person who just signed in to the page of their code, and leaves them alone when they are on it', async () => {
  await claimCode('code', true);
  await start();
  expect(server.went).toEqual(['/c/code']);
  noteLinkPage('code');
  await start();
  expect(server.went).toEqual(['/c/code']);
});

it('"Not now" pressed at once: nothing takes them back, and the code is not used again on the way out', async () => {
  await claimCode('code', false);
  noteLinkPage('code');
  await start(() => {
    forgetCode();
    void claimCode('code', false);
    noteLinkPage(null);
  });
  expect(server.went).toEqual([]);
  expect(server.claims).toEqual(['code']);
  expect(pendingConnectStore.get()).toBeNull();
});

it('joined because of a code that is over: Meet, with their own code; signed in with one: nothing', async () => {
  await claimCode('gone', true);
  await start();
  expect(server.went).toEqual(['/meet']);
  expect(arrivalStore.get()).toBe(true);
  arrivalStore.reset();
  await claimCode('gone', false);
  await start();
  expect(server.went).toEqual(['/meet']);
  expect(arrivalStore.get()).toBe(false);
});

it('"Not now" while the code is still being used up: nothing is kept for the next start', async () => {
  noteLinkPage('code');
  const claimed = claimCode('code', false);
  forgetCode();
  noteLinkPage(null);
  await claimed;
  expect(pendingConnectStore.get()).toBeNull();
});

describe('asked before this start of the app', () => {
  const asked = async () => {
    noteLinkPage('sam');
    await claimCode('sam', false);
    noteLinkPage(null);
    pendingConnectStore.set((kept) => kept && { ...kept, askedAt: Date.now() });
  };

  it('they said yes meanwhile: celebrate, and it is settled', async () => {
    await asked();
    server.ask = { status: 'connected', contact: {} };
    await start();
    expect(server.shown).toEqual(['accepted']);
    expect(pendingConnectStore.get()).toBeNull();
  });

  it('another code is opened at that moment: it stays', async () => {
    await asked();
    server.ask = { status: 'connected', contact: {} };
    noteLinkPage('priya');
    await start(() => void claimCode('priya', false));
    expect(pendingConnectStore.get()).toMatchObject({ token: 'priya', claim: 'claim-priya' });
    expect(server.shown).toEqual(['accepted']);
  });

  it('its own page is open again: the page says how it ended', async () => {
    await asked();
    server.ask = { status: 'closed' };
    noteLinkPage('sam');
    await start();
    expect(pendingConnectStore.get()).toMatchObject({ token: 'sam', claim: 'claim-sam' });
  });

  it('they say yes while the app runs: celebrated once, and nothing is left for the next start', async () => {
    const event = { contactId: 'sam', source: 'notification', outcome: 'connected', live: true } as const;
    await asked();
    server.ask = { status: 'connected', contact: {} };
    // Live: the popup comes with the event itself (connected.ts).
    appEvents.connected.emit(event);
    await vi.advanceTimersByTimeAsync(1000);
    expect([server.shown, pendingConnectStore.get()]).toEqual([[], null]);
    // Missed while the app was away.
    await asked();
    appEvents.linkYes.emit();
    await vi.advanceTimersByTimeAsync(1000);
    expect([server.shown, pendingConnectStore.get()]).toEqual([['accepted'], null]);
    appEvents.linkYes.emit();
    await vi.advanceTimersByTimeAsync(1000);
    expect(server.shown).toEqual(['accepted']);
  });

  it('someone else connected with me meanwhile: my ask still waits', async () => {
    await asked();
    server.ask = { status: 'asked' };
    appEvents.connected.emit({ contactId: 'priya', source: 'notification', outcome: 'connected', live: true });
    await vi.advanceTimersByTimeAsync(1000);
    expect(pendingConnectStore.get()).toMatchObject({ token: 'sam' });
  });
});
