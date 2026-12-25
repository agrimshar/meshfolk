import { describe, expect, it, vi } from 'vitest';

import { sealedStorage, type PlainStorage, type Seal } from './sealedStorage';

function memory(start: Record<string, string> = {}) {
  const kept = new Map(Object.entries(start));
  const plain: PlainStorage = {
    getItem: async (key) => kept.get(key) ?? null,
    setItem: async (key, value) => void kept.set(key, value),
    removeItem: async (key) => void kept.delete(key),
  };
  return { kept, plain };
}

/** Good enough to tell sealed from open, and one key from another. */
function sealWith(key: string): Seal {
  return {
    seal: async (text) => `${key}|${Buffer.from(text).toString('base64')}`,
    open: async (sealed) => {
      const [by, text] = sealed.split('|');
      return by === key ? Buffer.from(text, 'base64').toString() : null;
    },
  };
}

const SESSION = JSON.stringify({ access_token: 'a.b.c', user: { id: 'me' } });

describe('sealedStorage', () => {
  it('keeps nothing readable in plain storage, and gives back what was saved', async () => {
    const { kept, plain } = memory();
    const storage = sealedStorage(plain, async () => sealWith('k1'));
    await storage.setItem('session', SESSION);
    expect(kept.get('session')).toMatch(/^sealed1:/);
    expect(kept.get('session')).not.toContain('access_token');
    expect(await storage.getItem('session')).toBe(SESSION);
    await storage.removeItem('session');
    expect(await storage.getItem('session')).toBeNull();
  });

  it('reads the session an earlier build left in the open, and seals it on the way', async () => {
    const { kept, plain } = memory({ session: SESSION });
    const storage = sealedStorage(plain, async () => sealWith('k1'));
    expect(await storage.getItem('session')).toBe(SESSION);
    expect(kept.get('session')).toMatch(/^sealed1:/);
    expect(await storage.getItem('session')).toBe(SESSION);
  });

  it('never lets the old session win over one saved in the same moment', async () => {
    const { plain } = memory({ session: SESSION });
    const storage = sealedStorage(plain, async () => sealWith('k1'));
    const read = storage.getItem('session');
    const save = storage.setItem('session', 'newer');
    expect(await read).toBe(SESSION);
    await save;
    expect(await storage.getItem('session')).toBe('newer');
  });

  it('works as before on a phone with no place for a key', async () => {
    const { kept, plain } = memory({ session: SESSION });
    const storage = sealedStorage(plain, async () => null);
    expect(await storage.getItem('session')).toBe(SESSION);
    await storage.setItem('session', 'newer');
    expect(kept.get('session')).toBe('newer');
  });

  it('waits a moment for a key that cannot be read right after a start', async () => {
    const { plain } = memory();
    await sealedStorage(plain, async () => sealWith('k1')).setItem('session', SESSION);
    const locked = new Error('locked');
    const load = vi.fn<() => Promise<Seal | null>>().mockRejectedValueOnce(locked).mockRejectedValueOnce(locked).mockResolvedValue(sealWith('k1'));
    expect(await sealedStorage(plain, load, [1, 1, 1]).getItem('session')).toBe(SESSION);
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('throws when the key stays unreadable, keeps what is there, and asks again', async () => {
    const { kept, plain } = memory();
    const first = sealedStorage(plain, async () => sealWith('k1'));
    await first.setItem('session', SESSION);
    const sealed = kept.get('session');

    const load = vi.fn<() => Promise<Seal | null>>().mockRejectedValueOnce(new Error('locked')).mockResolvedValue(sealWith('k1'));
    const later = sealedStorage(plain, load, []);
    await expect(later.getItem('session')).rejects.toThrow('locked');
    expect(kept.get('session')).toBe(sealed);
    expect(await later.getItem('session')).toBe(SESSION);
    await later.getItem('session');
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('never saves in the open while the key cannot be read: it waits in memory, and is sealed with the next read', async () => {
    const { kept, plain } = memory();
    const load = vi.fn<() => Promise<Seal | null>>().mockRejectedValueOnce(new Error('locked')).mockRejectedValueOnce(new Error('locked')).mockResolvedValue(sealWith('k1'));
    const storage = sealedStorage(plain, load, []);
    await storage.setItem('session', SESSION);
    expect(await storage.getItem('session')).toBe(SESSION);
    expect([...kept.keys()]).toEqual([]);
    expect(await storage.getItem('session')).toBe(SESSION);
    expect(kept.get('session')).toMatch(/^sealed1:/);
    expect(await storage.getItem('session')).toBe(SESSION);
  });

  it('a sign-out in such a moment leaves nothing to be written later', async () => {
    const { kept, plain } = memory();
    const load = vi.fn<() => Promise<Seal | null>>().mockRejectedValueOnce(new Error('locked')).mockResolvedValue(sealWith('k1'));
    const storage = sealedStorage(plain, load, []);
    await storage.setItem('session', SESSION);
    await storage.removeItem('session');
    expect(await storage.getItem('session')).toBeNull();
    expect([...kept.keys()]).toEqual([]);
  });

  it('saves in the open rather than not at all when sealing fails', async () => {
    const { kept, plain } = memory();
    const storage = sealedStorage(plain, async () => ({ ...sealWith('k1'), seal: () => Promise.reject(new Error('no')) }));
    await storage.setItem('session', SESSION);
    expect(kept.get('session')).toBe(SESSION);
    expect(await storage.getItem('session')).toBe(SESSION);
  });

  it('reads as signed out when the key is gone, and starts again with the new one', async () => {
    const { plain } = memory();
    await sealedStorage(plain, async () => sealWith('old phone')).setItem('session', SESSION);
    const storage = sealedStorage(plain, async () => sealWith('new phone'));
    expect(await storage.getItem('session')).toBeNull();
    await storage.setItem('session', 'signed in again');
    expect(await storage.getItem('session')).toBe('signed in again');
  });
});
