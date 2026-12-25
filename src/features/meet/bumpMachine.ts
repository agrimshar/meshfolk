// The bump, step by step, with nothing of React, the sensor or the server in it: useBump.ts hands
// those in, and bumpMachine.test.ts plays the other phone.
//
// idle -> armed (10 s) -> finding (the jolt: 3 s) -> sign (both phones show one picture and number:
// 30 s) -> agreed (I said "Same picture" and wait for the other) -> met, or back with one line:
// miss (nobody, or one of us said "Different": the same words, and nobody is told which), unclear (a
// miss while more than two phones were bumped at that moment: a code says whom I mean), late (the
// 30 seconds went by) or limited (too many bumps).
//
// What a person feels: light when armed, heavy at the jolt (this phone's own sensor, before any
// call), light when the picture comes, light at a miss. Names appear only after two yeses.
import type { ApiErrorCode, BumpResult, RedeemResult } from '@/lib/api.types';

/** What both phones show: one of the 20 pictures (SignScene) and a number from 10 to 99. */
export type BumpSign = Extract<BumpResult, { outcome: 'confirm' }>['sign'];

/** Armed this long, then back to rest with no message. */
export const ARM_MS = 10_000;
/** Listen this long after the arming haptic, so its motor does not reach the threshold. */
export const LISTEN_DELAY_MS = 200;
/** No match this long after the jolt: a miss. */
export const FIND_MS = 3_000;
/** At most one jolt this often. */
export const DEBOUNCE_MS = 1_500;
/** After a `waiting` answer, ask bumpStatus() this long after it. */
export const POLL_MS = [300, 700, 1200, 2000, 2800];
/** How long the server keeps a proposal. */
export const SIGN_MS = 30_000;
/** The server ends a proposal by its own clock, a moment before mine: over from here on means the time ran out. */
const LATE_FROM_MS = 25_000;
/** While the picture shows, ask this often what the other phone said. */
export const SIGN_POLL_MS = 1_500;

export type BumpStage = 'idle' | 'armed' | 'finding' | 'sign' | 'agreed' | 'miss' | 'unclear' | 'late' | 'limited';

export type BumpIO = {
  connect: () => Promise<BumpResult>;
  status: () => Promise<BumpResult>;
  confirm: (pairId: string, yes: boolean) => Promise<BumpResult>;
  errorCode: (error: unknown) => ApiErrorCode;
  /** Starts the sensor; `jolt` at the threshold. Returns stop. */
  listen: (jolt: () => void) => () => void;
  /** A notification says that I am connected with someone: ask the server at once. */
  onNews: (run: () => void) => () => void;
  buzz: (kind: 'light' | 'heavy') => void;
  /** What the content of Meet does: the jolt, the discs closing in, the discs fading. */
  play: (move: 'start' | 'snap' | 'fade' | 'reset') => void;
  met: (result: RedeemResult) => void;
  now: () => number;
  changed: (stage: BumpStage, sign: BumpSign | null) => void;
};

export function createBumpMachine(io: BumpIO) {
  let stage: BumpStage = 'idle';
  let pair: { id: string; sign: BumpSign } | null = null;
  let onScreen = false;
  let foreground = true;
  let offs: (() => void)[] = [];
  let lastJoltAt = -Infinity;
  let shownAt = 0;
  /** One number for each bump: an answer to an older one is dropped. */
  let bump = 0;
  /** The server saw more than two phones bumped at the moment of this one. */
  let crowd = false;

  const away = () => !onScreen || !foreground;
  const deciding = () => stage === 'sign' || stage === 'agreed';

  function go(next: BumpStage) {
    if (!(next === 'sign' || next === 'agreed')) pair = null;
    if (stage === next) return;
    stage = next;
    io.changed(next, pair?.sign ?? null);
  }

  /** Sensor, timers and listeners off. */
  function quiet() {
    offs.forEach((off) => off());
    offs = [];
  }

  function later(ms: number, run: () => void) {
    const timer = setTimeout(run, ms);
    offs.push(() => clearTimeout(timer));
  }

  function rest() {
    quiet();
    go('idle');
  }

  function arm() {
    if (away() || stage === 'finding' || deciding()) return;
    bump += 1;
    crowd = false;
    quiet();
    io.buzz('light');
    go('armed');
    later(LISTEN_DELAY_MS, () => offs.push(io.listen(jolt)));
    later(ARM_MS, rest);
  }

  /** Haptic first, network last: nothing here waits for the server. */
  function jolt() {
    if (stage !== 'armed' || io.now() - lastJoltAt < DEBOUNCE_MS) return;
    lastJoltAt = io.now();
    quiet();
    io.buzz('heavy');
    io.play('start');
    go('finding');
    const mine = bump;
    later(FIND_MS, () => end(mine, 'miss'));
    io.connect().then(
      (result) => heard(mine, result, true),
      (error: unknown) => end(mine, io.errorCode(error) === 'rate_limited' ? 'limited' : 'miss'),
    );
  }

  function ask(mine: number) {
    if (mine !== bump || !(stage === 'finding' || deciding())) return;
    // A question that failed is asked again at the next step; the timer has the last word.
    io.status().then((result) => heard(mine, result, false), () => undefined);
  }

  function heard(mine: number, result: BumpResult, first: boolean) {
    if (mine !== bump) return;
    if ('contact' in result) {
      if (stage === 'idle' || stage === 'armed') return;
      if (stage === 'finding') io.play('snap');
      rest();
      io.met(result);
      return;
    }
    if (result.outcome === 'confirm') {
      if (stage === 'finding') show(mine, { id: result.pair_id, sign: result.sign });
      return;
    }
    if ('unclear' in result) crowd = true;
    // Nobody yet, while finding. While the picture shows: the other person said "Different", or the time is over.
    if (deciding()) end(mine, io.now() - shownAt < LATE_FROM_MS ? 'miss' : 'late');
    else if (first && stage === 'finding') {
      POLL_MS.forEach((ms) => later(ms, () => ask(mine)));
      offs.push(io.onNews(() => ask(mine)));
    }
  }

  function show(mine: number, next: { id: string; sign: BumpSign }) {
    quiet();
    pair = next;
    shownAt = io.now();
    io.play('snap');
    io.buzz('light');
    go('sign');
    later(SIGN_MS, () => end(mine, 'late'));
    offs.push(io.onNews(() => ask(mine)));
    const timer = setInterval(() => ask(mine), SIGN_POLL_MS);
    offs.push(() => clearInterval(timer));
  }

  function end(mine: number, how: 'miss' | 'late' | 'limited') {
    if (mine !== bump || !(stage === 'finding' || deciding())) return;
    quiet();
    if (away()) {
      // Not on Meet any more: no buzz and no line on return.
      io.play('reset');
      go('idle');
      return;
    }
    io.buzz('light');
    if (stage === 'finding') io.play('fade');
    go(how === 'miss' && crowd ? 'unclear' : how);
  }

  /** Meet left the screen, or the app the foreground. A bump that found someone goes on. */
  function leave() {
    if (stage !== 'finding' && !deciding()) rest();
  }

  return {
    /** The Bump button: arms, or puts it down again. */
    press() {
      if (stage === 'armed') rest();
      else arm();
    },
    jolt,
    /** "Same picture" or "Different". A yes can still be taken back while the other person has not said it. */
    answer(yes: boolean) {
      if (!pair || !(yes ? stage === 'sign' : deciding())) return;
      const mine = bump;
      const { id } = pair;
      if (!yes) {
        // My phone moves on at once; the server ends it for both.
        io.confirm(id, false).catch(() => undefined);
        end(mine, 'miss');
        return;
      }
      go('agreed');
      io.confirm(id, true).then(
        (result) => heard(mine, result, false),
        (error: unknown) => {
          if (mine !== bump || stage !== 'agreed') return;
          // No answer came: the press can be made again. Refused: it is over.
          if (io.errorCode(error) === 'network' || io.errorCode(error) === 'unknown') go('sign');
          else end(mine, io.now() - shownAt < LATE_FROM_MS ? 'miss' : 'late');
        },
      );
    },
    /** Scan was pressed: the line goes. */
    clear() {
      if (stage === 'finding' || deciding()) return;
      bump += 1;
      rest();
    },
    setOnScreen(value: boolean) {
      onScreen = value;
      if (away()) leave();
    },
    setForeground(value: boolean) {
      foreground = value;
      if (away()) leave();
    },
    dispose() {
      bump += 1;
      quiet();
    },
  };
}
