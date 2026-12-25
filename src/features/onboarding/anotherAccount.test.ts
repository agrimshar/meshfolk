// "Use another account": what goes with the person through the sign-out, and what does not.
import { describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ disk: new Map<string, string>(), said: null as ((person: null) => Promise<void>) | null }));

vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getItem: async (key: string) => phone.disk.get(key) ?? null,
    setItem: async (key: string, value: string) => void phone.disk.set(key, value),
    removeItem: async (key: string) => void phone.disk.delete(key),
    getAllKeys: async () => [...phone.disk.keys()],
  },
}));
vi.mock('react-native', () => ({ Platform: { OS: 'ios' }, AppState: { addEventListener: () => ({ remove: () => undefined }) } }));
vi.mock('@/lib/query', () => ({ claimCache: () => undefined, clearQueryCache: async () => undefined }));
vi.mock('@/lib/realtime/feed', () => ({ forgetLastNotification: async () => undefined }));
vi.mock('@/features/settings/shareFile', () => ({ clearSharedFiles: () => undefined }));
vi.mock('@/features/tour/tourDone', () => ({ forgetTourDoneHere: () => undefined }));
vi.mock('@/features/meet/pendingConnect', async () => ({
  pendingConnectStore: (await import('@/lib/store')).createStore(null, { persistKey: 'pending-connect' }),
}));
vi.mock('@/features/auth/returnTo', async () => ({ returnToStore: (await import('@/lib/store')).createStore(null) }));
// The session provider hears of a sign-out before signOut() resolves; the server may take its time.
vi.mock('@/features/auth/signIn', () => ({
  signOut: async () => {
    void phone.said?.(null);
    await new Promise((resolve) => setTimeout(resolve, 5));
  },
}));

const settled = () => new Promise((resolve) => setTimeout(resolve, 20));
const read = (key: string) => JSON.parse(phone.disk.get(`meshfolk-local:${key}`) ?? 'null') as unknown;
const code = { token: 'abc', claim: 'c', until: Date.now() + 60_000, joining: true, askedAt: null };

async function onTheNameStep(kept: typeof code | null) {
  const forget = await import('@/features/auth/forget');
  phone.said = forget.belongsTo;
  await forget.readOwner();
  // Whoever was here in the test before is signed out.
  await forget.belongsTo(null);
  await settled();
  phone.disk.clear();
  await forget.belongsTo('tom');
  const { pendingConnectStore } = await import('@/features/meet/pendingConnect');
  const { adultStore } = await import('@/features/auth/adult');
  const { aboutStore, onboardingDraft } = await import('./about');
  const { returnToStore } = await import('@/features/auth/returnTo');
  // Used once: dropped where the person lands (returnTo.ts).
  returnToStore.reset();
  pendingConnectStore.set(kept as never);
  adultStore.set(true);
  onboardingDraft.set((d) => ({ ...d, firstName: 'Tom', face: 3 }));
  aboutStore.set('name');
  await settled();
  return { ...(await import('./anotherAccount')), forget, pendingConnectStore, adultStore, aboutStore, onboardingDraft, returnToStore };
}

describe('Use another account', () => {
  it('takes the scanned code, the name, the monster and the tick along, and leads to the page of the code', async () => {
    const at = await onTheNameStep(code);
    const leaving = at.leaveForAnotherAccount();
    // At once, not when the server has answered: the page they land on reads them.
    expect(at.pendingConnectStore.get()).toEqual(code);
    expect(at.returnToStore.get()).toBe('/c/abc');
    await leaving;
    await settled();
    expect(at.onboardingDraft.get()).toMatchObject({ firstName: 'Tom', face: 3 });
    expect(at.adultStore.get()).toBe(true);
    // On the phone as well: Google leaves the page and comes back.
    expect(read('pending-connect')).toEqual(code);
    expect(read('joining')).toMatchObject({ firstName: 'Tom' });
    expect(read('adult')).toBe(true);
    // The rest of the account is gone.
    expect(at.aboutStore.get()).toBeNull();
    expect(phone.disk.has('meshfolk-local:about-due')).toBe(false);
    expect(phone.disk.has('meshfolk-owner')).toBe(false);
  });

  it('without a code leads nowhere special', async () => {
    const at = await onTheNameStep(null);
    await at.leaveForAnotherAccount();
    expect(at.returnToStore.get()).toBeNull();
    expect(at.onboardingDraft.get().firstName).toBe('Tom');
  });

  it('counts for that sign-out only: the next one leaves nothing', async () => {
    const at = await onTheNameStep(code);
    await at.leaveForAnotherAccount();
    await at.forget.belongsTo('priya');
    await at.forget.belongsTo(null);
    await settled();
    expect(at.pendingConnectStore.get()).toBeNull();
    expect(at.onboardingDraft.get().firstName).toBeNull();
    expect([...phone.disk.keys()].filter((key) => key !== 'meshfolk-owner')).toEqual([]);
  });
});
