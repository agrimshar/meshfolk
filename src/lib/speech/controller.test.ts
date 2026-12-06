import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CAP_MS,
  NO_SPEECH_MS,
  SILENCE_MS,
  STOP_GRACE_MS,
  SpeechController,
  type SpeechControllerOptions,
  type SpeechState,
} from './controller';
import type { SpeechEngine, SpeechHandlers, SpeechPermission } from './types';

/** A recognizer that the test drives by hand. */
function fakeEngine(o: { available?: boolean; permission?: SpeechPermission; request?: SpeechPermission; web?: boolean } = {}) {
  const calls = { starts: 0, stops: 0, aborts: 0, requests: 0 };
  let handlers: SpeechHandlers | null = null;
  const engine: SpeechEngine = {
    available: () => o.available ?? true,
    promptsOnStart: o.web ?? false,
    permission: async () => o.permission ?? 'granted',
    requestPermission: async () => {
      calls.requests++;
      return o.request ?? 'granted';
    },
    start: (h) => {
      calls.starts++;
      handlers = h;
      return {
        stop: () => {
          calls.stops++;
        },
        abort: () => {
          calls.aborts++;
        },
      };
    },
  };
  const h = () => {
    if (!handlers) throw new Error('not started');
    return handlers;
  };
  return { engine, calls, h };
}

function setup(engine: SpeechEngine | null, options: Partial<SpeechControllerOptions> = {}) {
  const states: SpeechState[] = [];
  const results: string[] = [];
  const haptics = { count: 0 };
  const opts: SpeechControllerOptions = { onResult: (t) => results.push(t), ...options };
  const c = new SpeechController({
    engine,
    options: () => opts,
    onState: (s) => states.push(s),
    haptic: () => {
      haptics.count++;
    },
  });
  return { c, states, results, haptics, phase: () => c.getState().phase };
}

/** Let resolved promises run. */
const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('SpeechController: support', () => {
  it('hides the mic with no engine (Expo Go)', () => {
    const t = setup(null);
    t.c.check();
    expect(t.c.getState()).toEqual({ phase: 'off', blocked: false, transcript: null });
  });

  it('hides the mic when the recognizer is missing (Firefox)', async () => {
    const t = setup(fakeEngine({ available: false }).engine);
    t.c.check();
    await flush();
    expect(t.phase()).toBe('off');
  });

  it('shows the mic when allowed or not asked yet', async () => {
    for (const permission of ['granted', 'ask'] as const) {
      const t = setup(fakeEngine({ permission }).engine);
      t.c.check();
      await flush();
      expect(t.phase()).toBe('idle');
    }
  });

  it('refused for good: no mic, the line shows (native)', async () => {
    const t = setup(fakeEngine({ permission: 'blocked' }).engine);
    t.c.check();
    await flush();
    expect(t.c.getState()).toEqual({ phase: 'off', blocked: true, transcript: null });
  });

  it('refused in the browser: no mic, no line', async () => {
    const t = setup(fakeEngine({ permission: 'unsupported', web: true }).engine);
    t.c.check();
    await flush();
    expect(t.c.getState()).toEqual({ phase: 'off', blocked: false, transcript: null });
  });
});

describe('SpeechController: a session', () => {
  async function listening(options: Partial<SpeechControllerOptions> = {}, engineOptions = {}) {
    const f = fakeEngine(engineOptions);
    const t = setup(f.engine, options);
    t.c.check();
    await flush();
    t.c.toggle();
    await flush();
    f.h().onStart();
    return { ...t, ...f };
  }

  it('starts at once when allowed, with one light haptic on start', async () => {
    const t = await listening();
    expect(t.calls.starts).toBe(1);
    expect(t.calls.requests).toBe(0);
    expect(t.phase()).toBe('listening');
    expect(t.haptics.count).toBe(1);
  });

  it('asks first when not asked yet, then starts', async () => {
    const t = await listening({}, { permission: 'ask', request: 'granted' });
    expect(t.calls.requests).toBe(1);
    expect(t.calls.starts).toBe(1);
  });

  it('a refusal at the prompt hides the mic and shows the line', async () => {
    const f = fakeEngine({ permission: 'ask', request: 'blocked' });
    const t = setup(f.engine);
    t.c.check();
    await flush();
    t.c.toggle();
    await flush();
    expect(f.calls.starts).toBe(0);
    expect(t.c.getState()).toEqual({ phase: 'off', blocked: true, transcript: null });
  });

  it('a first refusal on Android keeps the mic', async () => {
    const f = fakeEngine({ permission: 'ask', request: 'ask' });
    const t = setup(f.engine);
    t.c.check();
    await flush();
    t.c.toggle();
    await flush();
    expect(t.phase()).toBe('idle');
  });

  it('the browser starts in the same call as the tap', async () => {
    const f = fakeEngine({ permission: 'ask', web: true });
    const t = setup(f.engine);
    t.c.check();
    await flush();
    t.c.toggle();
    expect(f.calls.starts).toBe(1);
    expect(f.calls.requests).toBe(0);
  });

  it('streams the words, stops after 2 s of silence, tidies, then writes the field', async () => {
    let finish: (text: string) => void = () => undefined;
    const tidy = vi.fn((raw: string) => new Promise<string>((resolve) => (finish = resolve)));
    const t = await listening({ tidy });
    t.h().onText('I have raised');
    vi.advanceTimersByTime(SILENCE_MS - 100);
    t.h().onText('I have raised two seed rounds');
    expect(t.c.getState().transcript).toBe('I have raised two seed rounds');
    vi.advanceTimersByTime(SILENCE_MS - 100);
    expect(t.calls.stops).toBe(0);
    vi.advanceTimersByTime(100);
    expect(t.calls.stops).toBe(1);
    expect(t.phase()).toBe('stopping');
    t.h().onEnd();
    expect(t.phase()).toBe('tidying');
    expect(tidy).toHaveBeenCalledWith('I have raised two seed rounds');
    finish('I raised two seed rounds.');
    await flush();
    expect(t.results).toEqual(['I raised two seed rounds.']);
    expect(t.c.getState()).toEqual({ phase: 'idle', blocked: false, transcript: null });
  });

  it('a tap on stop ends it and keeps the words; with no tidy they go in as they are', async () => {
    const t = await listening();
    t.h().onText('someone who knows fundraising');
    t.c.toggle();
    expect(t.calls.stops).toBe(1);
    t.h().onEnd();
    expect(t.results).toEqual(['someone who knows fundraising']);
    expect(t.phase()).toBe('idle');
  });

  it('stops after 30 s even while words keep coming', async () => {
    const t = await listening();
    for (let ms = 0; ms < CAP_MS; ms += 1000) {
      t.h().onText(`word ${ms}`);
      vi.advanceTimersByTime(1000);
    }
    expect(t.calls.stops).toBe(1);
  });

  it('drops the session when nothing is heard for 6 s', async () => {
    const t = await listening();
    vi.advanceTimersByTime(NO_SPEECH_MS);
    expect(t.calls.aborts).toBe(1);
    t.h().onEnd();
    expect(t.results).toEqual([]);
    expect(t.phase()).toBe('idle');
  });

  it('ends by itself when the recognizer never ends after stop', async () => {
    const t = await listening();
    t.h().onText('hello there');
    t.c.toggle();
    vi.advanceTimersByTime(STOP_GRACE_MS);
    expect(t.calls.aborts).toBe(1);
    expect(t.results).toEqual(['hello there']);
    expect(t.phase()).toBe('idle');
  });

  it('a refusal in the browser hides the mic for the page', async () => {
    const t = await listening({}, { web: true });
    t.h().onError('unsupported');
    t.h().onEnd();
    expect(t.c.getState()).toEqual({ phase: 'off', blocked: false, transcript: null });
  });

  it('a tidy that throws gives the transcript', async () => {
    const t = await listening({ tidy: () => Promise.reject(new Error('x')) });
    t.h().onText('plain words');
    t.c.toggle();
    t.h().onEnd();
    await flush();
    expect(t.results).toEqual(['plain words']);
  });

  it('unmount drops everything: no result, late events ignored', async () => {
    const tidy = vi.fn(() => Promise.resolve('late'));
    const t = await listening({ tidy });
    t.h().onText('half a sentence');
    t.c.dispose();
    expect(t.calls.aborts).toBe(1);
    t.h().onEnd();
    await flush();
    expect(tidy).not.toHaveBeenCalled();
    expect(t.results).toEqual([]);
  });

  it('keeps the AI input to 1,000 characters', async () => {
    const tidy = vi.fn((raw: string) => Promise.resolve(raw));
    const t = await listening({ tidy });
    t.h().onText('word '.repeat(400));
    t.c.toggle();
    t.h().onEnd();
    expect(tidy.mock.calls[0][0].length).toBeLessThanOrEqual(1000);
  });
});
