// The contract between the mic's controller (controller.ts) and a platform's recognizer
// (engine.ts on iOS and Android, engine.web.ts in the browser). No React Native here.

/** What the platform says about the mic before anyone taps it. */
export type SpeechPermission =
  /** Allowed: a tap starts at once. */
  | 'granted'
  /** Not asked yet, or refused once on Android: a tap shows the system prompt. */
  | 'ask'
  /** Refused for good (iOS, Android): no mic; "Microphone access is off" with Open Settings. */
  | 'blocked'
  /** No mic here (refused in the browser, no recognizer): no mic and no line. */
  | 'unsupported';

/** Why a session ended badly. 'other': it just ends (nothing heard, a network hiccup). */
export type SpeechFault = 'blocked' | 'unsupported' | 'other';

export type SpeechHandlers = {
  /** The recognizer listens (after any browser prompt). */
  onStart: () => void;
  /** The whole transcript so far: the finished parts and the part still being heard. Never empty. */
  onText: (text: string) => void;
  /** Something went wrong. onEnd follows. */
  onError: (fault: SpeechFault) => void;
  /** Always last, once per session: after stop(), abort(), an error or the recognizer's own end. */
  onEnd: () => void;
};

export type SpeechSession = {
  /** Stop listening and keep the words: a last onText may come, then onEnd. */
  stop: () => void;
  /** Stop and drop the words: onEnd comes. */
  abort: () => void;
};

export type SpeechEngine = {
  /** False when this build, phone or browser has no recognizer. Synchronous and cheap. */
  available: () => boolean;
  /** True in the browser: it asks for the mic by itself when a session starts. */
  promptsOnStart: boolean;
  permission: () => Promise<SpeechPermission>;
  /** Shows the system prompt (iOS, Android). */
  requestPermission: () => Promise<SpeechPermission>;
  /** Starts at once, in the same call (Safari needs the tap's call stack). */
  start: (handlers: SpeechHandlers) => SpeechSession;
};
