// The mic's states and its stop rules (fixes handoff F5), with no React and no React Native,
// so controller.test.ts runs it under vitest with a fake engine and fake timers.
//
// off -> idle -> starting -> listening -> stopping -> (tidying) -> idle
// - off: no mic (no recognizer, Expo Go, Firefox, Brave, refused). `blocked` adds the
//   "Microphone access is off" line (iOS and Android only).
// - starting: the tap was taken; the system prompt (native) or the browser is getting ready.
// - listening: words stream in. Stops on a tap, after SILENCE_MS with no new words, after
//   CAP_MS, or when the app goes to the background. Nothing heard for NO_SPEECH_MS: dropped.
// - stopping: waiting for the recognizer's last words; ends itself after STOP_GRACE_MS.
// - tidying: `tidy` (the sentence's AI step) runs; then onResult gets its text.
import { MAX_TRANSCRIPT, cutAtWord } from './text';
import type { SpeechEngine, SpeechFault, SpeechPermission, SpeechSession } from './types';

export type SpeechPhase = 'off' | 'idle' | 'starting' | 'listening' | 'stopping' | 'tidying';

export type SpeechState = {
  phase: SpeechPhase;
  /** iOS and Android: the mic permission is off for good. */
  blocked: boolean;
  /** The words heard, while starting, listening, stopping and tidying. Null otherwise. */
  transcript: string | null;
};

export const INITIAL_SPEECH_STATE: SpeechState = { phase: 'off', blocked: false, transcript: null };

/** F5: stop after 2 seconds of silence (no new words). */
export const SILENCE_MS = 2000;
/** F5: stop after 30 seconds. */
export const CAP_MS = 30_000;
/** Nothing heard this long after listening started: drop the session. */
export const NO_SPEECH_MS = 6000;
/** After stop or abort, end anyway if the recognizer has not ended by then. */
export const STOP_GRACE_MS = 2000;

export type SpeechControllerOptions = {
  /** The text for the field, once per session (after `tidy` when given). */
  onResult: (text: string) => void;
  /** Optional step between listening and the field. Gets the transcript (at most 1,000 characters). Should not throw; if it does, the transcript is used. */
  tidy?: (transcript: string) => Promise<string>;
};

export type SpeechControllerDeps = {
  engine: SpeechEngine | null;
  /** The latest options (the hook keeps them in a ref). */
  options: () => SpeechControllerOptions;
  onState: (state: SpeechState) => void;
  /** Light haptic when listening starts (F16: "Mic starts listening"). */
  haptic: () => void;
};

type TimerName = 'cap' | 'silence' | 'noSpeech' | 'grace';

const RUNNING: readonly SpeechPhase[] = ['starting', 'listening', 'stopping'];

export class SpeechController {
  private state: SpeechState = INITIAL_SPEECH_STATE;
  private session: SpeechSession | null = null;
  private alive = false;
  private permission: 'granted' | 'ask' = 'ask';
  private fault: SpeechFault | null = null;
  /** Bumped when a session or a permission request is over: late callbacks of older ones are dropped. */
  private generation = 0;
  private timers: Partial<Record<TimerName, ReturnType<typeof setTimeout>>> = {};

  constructor(private readonly deps: SpeechControllerDeps) {}

  getState(): SpeechState {
    return this.state;
  }

  /** On mount, and when the app comes back to the front: is there a mic, and may it listen? */
  check = (): void => {
    this.alive = true;
    const { engine } = this.deps;
    if (this.state.phase !== 'off' && this.state.phase !== 'idle') return;
    if (!engine || !engine.available()) return this.set({ phase: 'off', blocked: false, transcript: null });
    const generation = this.generation;
    engine.permission().then(
      (permission) => {
        if (!this.alive || generation !== this.generation) return;
        if (this.state.phase === 'off' || this.state.phase === 'idle') this.apply(permission);
      },
      () => undefined,
    );
  };

  /** On unmount: drop the session and every timer; late answers are ignored. */
  dispose = (): void => {
    this.alive = false;
    this.generation++;
    this.clearTimers();
    this.session?.abort();
    this.session = null;
  };

  /** The MicButton: start when idle, stop while starting or listening. */
  toggle = (): void => {
    if (!this.alive) return;
    if (this.state.phase === 'idle') this.begin();
    else if (this.state.phase === 'starting' || this.state.phase === 'listening') this.stop();
  };

  /** Stop and keep the words: a tap, the silence, the cap, the app going to the background. */
  stop = (): void => {
    if (this.state.phase !== 'starting' && this.state.phase !== 'listening') return;
    this.clearTimers();
    const session = this.session;
    if (!session) {
      // Still waiting for the system prompt: forget the tap.
      this.generation++;
      return this.set({ phase: 'idle', blocked: false, transcript: null });
    }
    this.set({ ...this.state, phase: 'stopping' });
    session.stop();
    this.later('grace', STOP_GRACE_MS, () => {
      session.abort();
      this.end();
    });
  };

  private apply(permission: SpeechPermission) {
    if (permission === 'blocked') return this.set({ phase: 'off', blocked: true, transcript: null });
    if (permission === 'unsupported') return this.set({ phase: 'off', blocked: false, transcript: null });
    this.permission = permission;
    this.set({ phase: 'idle', blocked: false, transcript: null });
  }

  private begin() {
    const { engine } = this.deps;
    if (!engine) return;
    this.fault = null;
    this.set({ phase: 'starting', blocked: false, transcript: null });
    if (this.permission === 'granted' || engine.promptsOnStart) return this.listen(engine);
    const generation = this.generation;
    engine.requestPermission().then(
      (permission) => {
        if (!this.alive || generation !== this.generation || this.state.phase !== 'starting') return;
        if (permission !== 'granted') return this.apply(permission);
        this.permission = 'granted';
        this.listen(engine);
      },
      () => {
        if (this.alive && generation === this.generation) this.set({ phase: 'idle', blocked: false, transcript: null });
      },
    );
  }

  private listen(engine: SpeechEngine) {
    const generation = ++this.generation;
    const live = () => this.alive && generation === this.generation;
    this.session = engine.start({
      onStart: () => {
        if (live()) this.started();
      },
      onText: (text) => {
        if (live()) this.heard(text);
      },
      onError: (fault) => {
        if (live()) this.fault = fault;
      },
      onEnd: () => {
        if (live()) this.end();
      },
    });
  }

  private started() {
    if (this.state.phase !== 'starting') return;
    this.set({ ...this.state, phase: 'listening' });
    this.deps.haptic();
    this.later('cap', CAP_MS, () => this.stop());
    this.later('noSpeech', NO_SPEECH_MS, () => this.drop());
  }

  private heard(text: string) {
    if (!text.trim() || !RUNNING.includes(this.state.phase)) return;
    if (this.state.phase === 'starting') this.started();
    this.set({ ...this.state, transcript: text });
    if (this.state.phase !== 'listening') return;
    this.clear('noSpeech');
    this.later('silence', SILENCE_MS, () => this.stop());
  }

  /** Nothing was heard: stop and drop. */
  private drop() {
    if (this.state.phase !== 'listening' || this.state.transcript) return;
    this.clearTimers();
    const session = this.session;
    this.set({ ...this.state, phase: 'stopping' });
    session?.abort();
    this.later('grace', STOP_GRACE_MS, () => this.end());
  }

  /** The session is over: tidy the words, or go back to idle (or off after a fault). */
  private end() {
    if (!RUNNING.includes(this.state.phase)) return;
    this.clearTimers();
    this.generation++;
    this.session = null;
    const fault = this.fault;
    const words = this.state.transcript?.trim() ? cutAtWord(this.state.transcript, MAX_TRANSCRIPT) : '';
    if (!words) return this.settle(fault);
    const { tidy, onResult } = this.deps.options();
    if (!tidy) {
      onResult(words);
      return this.settle(fault);
    }
    this.set({ phase: 'tidying', blocked: false, transcript: words });
    const generation = this.generation;
    tidy(words)
      .catch(() => words)
      .then((text) => {
        if (!this.alive || generation !== this.generation || this.state.phase !== 'tidying') return;
        this.deps.options().onResult(text);
        this.settle(fault);
      });
  }

  private settle(fault: SpeechFault | null) {
    if (fault === 'blocked') return this.set({ phase: 'off', blocked: true, transcript: null });
    if (fault === 'unsupported') return this.set({ phase: 'off', blocked: false, transcript: null });
    this.set({ phase: 'idle', blocked: false, transcript: null });
  }

  private set(state: SpeechState) {
    this.state = state;
    this.deps.onState(state);
  }

  private later(name: TimerName, ms: number, run: () => void) {
    this.clear(name);
    this.timers[name] = setTimeout(() => {
      delete this.timers[name];
      run();
    }, ms);
  }

  private clear(name: TimerName) {
    const timer = this.timers[name];
    if (timer !== undefined) clearTimeout(timer);
    delete this.timers[name];
  }

  private clearTimers() {
    for (const name of Object.keys(this.timers) as TimerName[]) this.clear(name);
  }
}
