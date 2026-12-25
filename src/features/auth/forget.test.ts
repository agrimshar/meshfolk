// Whose things are on the device: every way a person can go, and what is left. A phone is a Map; a
// start is the modules loaded again.
import { beforeEach, describe, expect, it, vi } from 'vitest';

const OWNER = 'meshfolk-owner';
const phone = vi.hoisted(() => ({ disk: new Map<string, string>(), order: [] as string[], person: null as string | null }));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => phone.disk.get(key) ?? null,
    setItem: async (key: string, value: string) => void phone.disk.set(key, value),
    removeItem: async (key: string) => {
      if (phone.disk.delete(key)) phone.order.push(key);
    },
    getAllKeys: async () => [...phone.disk.keys()],
  },
}));
vi.mock('@react-native-community/netinfo', () => ({ default: { configure: () => undefined, addEventListener: () => () => undefined } }));
vi.mock('@/lib/env', () => ({ env: { supabaseUrl: 'https://server.example' } }));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, AppState: { addEventListener: () => ({ remove: () => undefined }) } }));
vi.mock('@/lib/backend', () => ({ api: {} }));
vi.mock('@/lib/supabase', () => ({
  lineWatch: { watch: () => () => undefined, wake: () => undefined },
  sessionKeeper: { person: async () => phone.person, watch: () => () => undefined, wake: () => undefined, check: async () => undefined },
}));
vi.mock('@/features/settings/shareFile', () => ({ clearSharedFiles: () => undefined }));

/** Everything the app may have written, some of it by screens that were never opened in this run. */
const leftBehind = () => {
  phone.disk.set('meshfolk-local:introduce-draft', '"private"');
  phone.disk.set('meshfolk-local:last-notification:agrim', '7');
  phone.disk.set('meshfolk.tourDone', '{}');
  phone.disk.set('meshfolk-query-cache', JSON.stringify({ owner: 'agrim', buster: '3', timestamp: Date.now(), clientState: { queries: [], mutations: [] } }));
  phone.disk.set('meshfolk-offline-queue', JSON.stringify({ v: 1, owner: 'agrim', items: [] }));
  phone.disk.set('meshfolk-theme', 'dark');
};
/** As src/features/auth/session.tsx does at the start. */
async function start(person: string | null) {
  vi.resetModules();
  phone.person = person;
  const forget = await import('./forget');
  await forget.readOwner();
  await forget.belongsTo(person);
  return forget;
}
const keys = () => [...phone.disk.keys()].sort();
const settled = () => new Promise((resolve) => setTimeout(resolve, 20));

beforeEach(() => {
  phone.disk.clear();
  phone.order = [];
});

describe('everything goes, the name of its owner last', () => {
  it('when somebody signs out', async () => {
    const { belongsTo } = await start('agrim');
    leftBehind();
    expect(phone.disk.get(OWNER)).toBe('agrim');
    await belongsTo(null);
    await settled();
    expect(keys()).toEqual(['meshfolk-theme']);
    expect(phone.order.at(-1)).toBe(OWNER);
  });

  it('when the session has ended while the app was closed, or the app was closed half way', async () => {
    leftBehind();
    phone.disk.set(OWNER, 'agrim');
    await start(null);
    await settled();
    expect(keys()).toEqual(['meshfolk-theme']);
  });

  it('when the session said so before the device was read', async () => {
    leftBehind();
    phone.disk.set(OWNER, 'agrim');
    vi.resetModules();
    const { belongsTo, readOwner } = await import('./forget');
    const event = belongsTo(null);
    await readOwner();
    await event;
    await settled();
    expect(keys()).toEqual(['meshfolk-theme']);
  });

  it('when another person is here', async () => {
    leftBehind();
    phone.disk.set(OWNER, 'agrim');
    await start('priya');
    await settled();
    expect(keys()).toEqual(['meshfolk-owner', 'meshfolk-theme']);
    expect(phone.disk.get(OWNER)).toBe('priya');
  });
});

describe('was somebody signed in here before? (what the email form opens on)', () => {
  it('no, on a phone that nobody signed in on, also with a scanned code waiting', async () => {
    phone.disk.set('meshfolk-local:pending-connect', '"code"');
    expect((await start(null)).someoneWasHere()).toBe(false);
  });
  it('yes after a sign-out, and when the session ended while the app was closed', async () => {
    const { belongsTo, someoneWasHere } = await start('agrim');
    await belongsTo(null);
    expect(someoneWasHere()).toBe(true);
    phone.disk.set(OWNER, 'agrim');
    expect((await start(null)).someoneWasHere()).toBe(true);
  });
  it('and the sign-out leaves nothing on the phone that says so', async () => {
    const { belongsTo } = await start('agrim');
    await belongsTo(null);
    await settled();
    expect(keys()).toEqual([]);
    expect((await start(null)).someoneWasHere()).toBe(false);
  });
});

describe('nothing goes', () => {
  it('for the person whose it is, at every start', async () => {
    leftBehind();
    const before = keys();
    await start('agrim');
    await start('agrim');
    expect(keys()).toEqual([...before, OWNER].sort());
  });

  it('for a visitor: the code that was opened as a link stays, and goes with them through the sign-in', async () => {
    phone.disk.set('meshfolk-local:pending-connect', '"code"');
    const { belongsTo } = await start(null);
    await belongsTo(null);
    await belongsTo('agrim');
    await settled();
    expect(phone.disk.get('meshfolk-local:pending-connect')).toBe('"code"');
    expect(phone.disk.get(OWNER)).toBe('agrim');
  });
});
