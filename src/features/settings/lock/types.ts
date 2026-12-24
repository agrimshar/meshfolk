// How this phone unlocks, behind one interface: engine.ts (iOS, Android), engine.web.ts (nothing,
// but for the stub of the browser script).

/** face: Face ID or an Android face unlock. finger: Touch ID or a fingerprint. code: the phone's own code. */
export type LockMethod = 'face' | 'finger' | 'code';

export type LockEngine = {
  /** null: this phone has no screen lock at all. */
  method: () => Promise<LockMethod | null>;
  /** The system's own question, with the phone's code as the second way. True when it is the owner. */
  unlock: (reason: string) => Promise<boolean>;
};
