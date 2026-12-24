// What a phone can do with notifications, behind one interface: engine.ts (iOS, Android),
// engine.web.ts (nothing, but for the stub that the browser script walks the screens with).

/** ask: the system question can still be asked. blocked: only the phone's settings can change it. */
export type PushPermission = 'ask' | 'granted' | 'blocked';

export type PushEngine = {
  platform: 'ios' | 'android';
  permission: () => Promise<PushPermission>;
  /** The system question (once per install on iOS). */
  request: () => Promise<PushPermission>;
  /** This phone's address for a push: "ExponentPushToken[...]". Needs the network. */
  token: () => Promise<string>;
  /** This phone receives nothing more until `token` is called again. Works offline. */
  forget: () => Promise<void>;
  /** The system gave the phone a new address. */
  onNewToken: (listener: () => void) => () => void;
  /** A tap on a notification, also the one that started the app. `data` is what the server put in. */
  onTap: (listener: (data: unknown) => void) => () => void;
  /** Asked for each notification that arrives while the app is on screen. */
  showWhileOpen: (decide: (data: unknown) => boolean) => void;
  /** Take the notifications that match out of the notification centre. */
  clear: (matches: (data: unknown) => boolean) => Promise<void>;
  openSettings: () => void;
};
