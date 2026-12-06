// Bump on Meet (bump handoff): the state machine behind the pill (BumpPill) and the impact layer
// (BumpImpact). One useBump() lives in MeetScreen.
//
// Stages: idle, armed (listening for up to 10 s), finding (the impact happened; asking the
// server, up to 3 s), miss ("No match this time"), limited ("Too many bumps").
//
// What a person feels, and nothing else: light (armed), heavy (the impact, from this phone's
// own sensor, before any network call), then the celebration of showConnected(), or one light
// tap at a miss. The sensor is never on while a haptic plays: it starts 200 ms after the
// arming tap and stops before the impact thump. The detector runs on plain variables inside the
// listener; React state changes only with the stage. Every animation runs on shared values.
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';

import { useSession } from '@/features/auth/session';
import { useReducedMotion } from '@/lib/accessibility';
import type { BumpResult } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { errorCode } from '@/lib/errors';
import { appEvents } from '@/lib/events';
import { haptics } from '@/lib/haptics';

import {
  Accelerometer,
  ARM_MS,
  BUMP_SIM,
  bumpAvailable,
  bumpCopy,
  bumpErrorStage,
  bumpMatch,
  createDetector,
  DEBOUNCE_MS,
  FIND_MS,
  LISTEN_DELAY_MS,
  POLL_MS,
  SAMPLE_MS,
  T,
} from './bump';
import { useBumpImpact, type BumpImpactController } from './BumpImpact';
import { connectedStore, showRedeemResult } from './connected';

export type BumpStage = 'idle' | 'armed' | 'finding' | 'miss' | 'limited';

export type BumpModel = {
  /** False on the web, without a sensor or a threshold, or with the kill switch: show nothing. */
  available: boolean;
  stage: BumpStage;
  copy: typeof bumpCopy;
  /** A tap on the pill: arms it; while armed, cancels (no haptic). Nothing while finding. */
  press: () => void;
  /** "Try again" on the miss line: arms in one tap. */
  tryAgain: () => void;
  /** "Scan" on the miss or limited line: clears the line and opens the scanner. */
  scan: () => void;
  /** Development only (EXPO_PUBLIC_BUMP_SIM=1): a long press on the armed pill fires as a bump. */
  simFire: (() => void) | undefined;
  impact: BumpImpactController;
  /** My monster, for the finding disc. */
  myFace: number;
  reduceMotion: boolean;
};

type Machine = ReturnType<typeof createBumpMachine>;

function createBumpMachine(io: { setStage: (stage: BumpStage) => void; impact: BumpImpactController }) {
  let stage: BumpStage = 'idle';
  let reduced = false;
  let focused = false;
  let foreground = AppState.currentState === 'active';
  let sensor: { remove: () => void } | null = null;
  let timers: ReturnType<typeof setTimeout>[] = [];
  let listeners: (() => void)[] = [];
  /** Watches the Connected popup from the impact on; outlives a miss (a late match still clears the line). */
  let popupWatch: (() => void) | null = null;
  let lastFireAt = -Infinity;
  /** One number per attempt: a reply for an older attempt is dropped. */
  let attempt = 0;

  const away = () => !focused || !foreground;

  function go(next: BumpStage) {
    if (stage === next) return;
    stage = next;
    io.setStage(next);
    if (next === 'armed') AccessibilityInfo.announceForAccessibility(bumpCopy.announceArmed);
    else if (next === 'miss') AccessibilityInfo.announceForAccessibility(bumpCopy.announceMiss);
  }

  function later(ms: number, run: () => void) {
    timers.push(setTimeout(run, ms));
  }

  function stopListening() {
    sensor?.remove();
    sensor = null;
  }

  /** Sensor, timers and event listeners off. The popup watch stays. */
  function clearAll() {
    stopListening();
    timers.forEach(clearTimeout);
    timers = [];
    listeners.forEach((off) => off());
    listeners = [];
  }

  function unwatchPopup() {
    popupWatch?.();
    popupWatch = null;
  }

  function listen() {
    if (stage !== 'armed' || !Accelerometer || !T) return;
    const detect = createDetector(T);
    Accelerometer.setUpdateInterval(SAMPLE_MS);
    sensor = Accelerometer.addListener(({ x, y, z }) => {
      if (detect(x, y, z)) fire();
    });
  }

  function arm() {
    if (away()) return;
    attempt += 1;
    clearAll();
    unwatchPopup();
    haptics.light();
    go('armed');
    later(LISTEN_DELAY_MS, listen);
    later(ARM_MS, () => {
      if (stage !== 'armed') return;
      clearAll();
      go('idle');
    });
  }

  /** The impact. Haptic first, network last: nothing here waits for the server. */
  function fire() {
    if (stage !== 'armed') return;
    const now = Date.now();
    if (now - lastFireAt < DEBOUNCE_MS) return;
    lastFireAt = now;
    stopListening();
    haptics.heavy();
    io.impact.start(reduced);
    clearAll();
    go('finding');
    const mine = attempt;
    later(FIND_MS, () => end(mine, 'miss'));
    // The Connected popup opened by the realtime path (the other phone's match reached me first).
    popupWatch = connectedStore.subscribe(() => {
      if (mine !== attempt || !connectedStore.get()) return;
      if (stage === 'finding') io.impact.snap();
      if (stage === 'finding' || stage === 'miss') {
        clearAll();
        unwatchPopup();
        go('idle');
      }
    });
    api.bumpConnect().then(
      (result) => reply(mine, result, true),
      (error: unknown) => end(mine, bumpErrorStage(errorCode(error))),
    );
  }

  function reply(mine: number, result: BumpResult, first: boolean) {
    if (mine !== attempt) return;
    const match = bumpMatch(result);
    if (!match) {
      if (first && stage === 'finding') waitForMatch(mine);
      return;
    }
    // A match after the miss line (a slow reply) is still a connection: show it.
    if (stage !== 'finding' && stage !== 'miss') return;
    const wasFinding = stage === 'finding';
    clearAll();
    unwatchPopup();
    showRedeemResult(match, 'bump');
    if (wasFinding) io.impact.snap();
    go('idle');
  }

  /** `waiting`: ask again on the poll schedule, and at once when a notification arrives. */
  function waitForMatch(mine: number) {
    const ask = () => {
      if (mine !== attempt || stage !== 'finding') return;
      api.bumpStatus().then(
        (result) => reply(mine, result, false),
        () => undefined, // the next poll, or the 3 s miss, decides
      );
    };
    POLL_MS.forEach((ms) => later(ms, ask));
    listeners.push(
      appEvents.connected.on((event) => {
        if (event.source === 'notification') ask();
      }),
    );
  }

  function end(mine: number, kind: 'miss' | 'limited') {
    if (mine !== attempt || stage !== 'finding') return;
    clearAll();
    if (away()) {
      // Not on Meet any more: no buzz and no line on return.
      io.impact.reset();
      go('idle');
      return;
    }
    haptics.light();
    io.impact.fade();
    go(kind);
  }

  /** Meet left view, or the app left the foreground. */
  function leave() {
    if (stage === 'armed') {
      clearAll();
      go('idle');
    } else if (stage === 'miss' || stage === 'limited') {
      unwatchPopup();
      go('idle');
    }
    // finding goes on: a match still opens the popup (shown when Meet is back); a miss ends silently.
  }

  return {
    press() {
      if (stage === 'finding') return;
      if (stage === 'armed') {
        clearAll();
        go('idle');
        return;
      }
      arm();
    },
    arm,
    fire,
    scan(openScan: () => void) {
      attempt += 1;
      clearAll();
      unwatchPopup();
      go('idle');
      openScan();
    },
    setReduced(value: boolean) {
      reduced = value;
    },
    setFocused(value: boolean) {
      focused = value;
      if (away()) leave();
    },
    setForeground(value: boolean) {
      foreground = value;
      if (away()) leave();
    },
    dispose() {
      attempt += 1;
      clearAll();
      unwatchPopup();
    },
  };
}

/** Bump on Meet: see the header. `openScan` is useMeet().openScan. */
export function useBump(options: { openScan: () => void }): BumpModel {
  const [available, setAvailable] = useState(false);
  const [stage, setStage] = useState<BumpStage>('idle');
  const impact = useBumpImpact();
  const reduceMotion = useReducedMotion();
  const { profile } = useSession();
  const [machine] = useState<Machine>(() => createBumpMachine({ setStage, impact }));

  useEffect(() => {
    let live = true;
    void bumpAvailable().then((value) => {
      if (live) setAvailable(value);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    machine.setReduced(reduceMotion);
  }, [machine, reduceMotion]);

  useFocusEffect(
    useCallback(() => {
      if (!available) return undefined;
      machine.setFocused(true);
      return () => machine.setFocused(false);
    }, [machine, available]),
  );

  useEffect(() => {
    if (!available) return undefined;
    const sub = AppState.addEventListener('change', (s) => machine.setForeground(s === 'active'));
    return () => sub.remove();
  }, [machine, available]);

  useEffect(() => () => machine.dispose(), [machine]);

  return {
    available,
    stage,
    copy: bumpCopy,
    press: machine.press,
    tryAgain: machine.arm,
    scan: () => machine.scan(options.openScan),
    simFire: __DEV__ && BUMP_SIM ? machine.fire : undefined,
    impact,
    myFace: profile?.avatar ?? 0,
    reduceMotion,
  };
}
