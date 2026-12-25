// The session's storage in a browser: localStorage. While pages are rendered on the server there
// is none, so the exported HTML is always signed out and the client picks up the session after
// hydration.
const isServer = typeof window === 'undefined';

export const authStorage = {
  getItem: async (key: string): Promise<string | null> => (isServer ? null : window.localStorage.getItem(key)),
  setItem: async (key: string, value: string): Promise<void> => {
    if (!isServer) window.localStorage.setItem(key, value);
  },
  removeItem: async (key: string): Promise<void> => {
    if (!isServer) window.localStorage.removeItem(key);
  },
};
