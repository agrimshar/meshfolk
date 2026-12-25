// Bump on Meet: joins bumpMachine.ts (what happens when) to this phone, the server and the app. One
// useBump() lives in MeetScreen. The sensor listener runs on plain variables; React state changes
// only with the stage, and every animation runs on shared values (BumpImpact).
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { signScenes } from '@/components/signScenes';
import { useSession } from '@/features/auth/session';
import { useReducedMotion } from '@/lib/accessibility';
import { api } from '@/lib/backend';
import { errorCode } from '@/lib/errors';
import { appEvents } from '@/lib/events';
import { haptics } from '@/lib/haptics';

import { Accelerometer, BUMP_SIM, bumpAvailable, bumpCopy, createDetector, SAMPLE_MS, T } from './bump';
import { useBumpImpact, type BumpImpactController } from './BumpImpact';
import { createBumpMachine, type BumpSign, type BumpStage } from './bumpMachine';
import { unlockChime } from './chime';
import { showRedeemResult } from './connected';

export type BumpModel = {
  /** False on the web, without a sensor or a threshold, or with the kill switch: show nothing. */
  available: boolean;
  stage: BumpStage;
  label: string;
  /** The longest `label` there is. */
  widestLabel: string;
  spokenLabel: string;
  /** What to do while it is armed, what it does after the jolt, or why nothing came of it; null at rest. */
  line: string | null;
  /** Arms it; while armed, puts it down again. Nothing while it looks for someone. */
  press: () => void;
  /** Scan was pressed: the line goes. */
  clear: () => void;
  /** Development only (BUMP_SIM): a long press on the armed button is the jolt. */
  simulate: (() => void) | undefined;
  /** "Same on both phones?", or null. */
  sign: {
    title: string;
    scene: number;
    number: number;
    spoken: string;
    same: { label: string; onPress: () => void; pending: boolean };
    different: { label: string; onPress: () => void };
    /** Under the picture: what to do, then what we wait for. */
    note: string;
  } | null;
  impact: BumpImpactController;
  /** My monster, for the finding disc. */
  myFace: number;
  reduceMotion: boolean;
};

function listen(jolt: () => void): () => void {
  if (!Accelerometer || !T) return () => undefined;
  const detect = createDetector(T);
  Accelerometer.setUpdateInterval(SAMPLE_MS);
  const sensor = Accelerometer.addListener(({ x, y, z }) => {
    if (detect(x, y, z)) jolt();
  });
  return () => sensor.remove();
}

const lines: Partial<Record<BumpStage, string>> = {
  armed: bumpCopy.armedCaption,
  finding: bumpCopy.finding,
  miss: bumpCopy.miss,
  unclear: bumpCopy.unclear,
  late: bumpCopy.late,
  limited: bumpCopy.limited,
};

export function useBump(): BumpModel {
  const [available, setAvailable] = useState(false);
  const [{ stage, sign }, setState] = useState<{ stage: BumpStage; sign: BumpSign | null }>({ stage: 'idle', sign: null });
  const impact = useBumpImpact();
  const reduceMotion = useReducedMotion();
  const { profile } = useSession();
  const [machine] = useState(() =>
    createBumpMachine({
      connect: () => api.bumpConnect(),
      status: () => api.bumpStatus(),
      confirm: (pairId, yes) => api.bumpConfirm(pairId, yes),
      errorCode,
      listen,
      onNews: (run) => appEvents.connected.on((event) => event.source === 'notification' && run()),
      buzz: (kind) => haptics[kind](),
      play: (move) => impact[move](),
      met: (result) => showRedeemResult(result, 'bump'),
      now: () => Date.now(),
      changed: (next, nextSign) => setState({ stage: next, sign: nextSign }),
    }),
  );

  useEffect(() => {
    let live = true;
    void bumpAvailable().then((value) => {
      if (live) setAvailable(value);
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => impact.setReduced(reduceMotion), [impact, reduceMotion]);

  useFocusEffect(
    useCallback(() => {
      if (!available) return undefined;
      machine.setOnScreen(true);
      return () => machine.setOnScreen(false);
    }, [machine, available]),
  );

  useEffect(() => {
    if (!available) return undefined;
    const sub = AppState.addEventListener('change', (s) => machine.setForeground(s === 'active'));
    return () => sub.remove();
  }, [machine, available]);

  useEffect(() => () => machine.dispose(), [machine]);

  const armed = stage === 'armed';
  return {
    available,
    stage,
    label: armed ? bumpCopy.armed : bumpCopy.pill,
    widestLabel: bumpCopy.armed,
    spokenLabel: armed ? bumpCopy.armed : bumpCopy.pillLabel,
    line: lines[stage] ?? null,
    press: () => {
      unlockChime();
      machine.press();
    },
    clear: machine.clear,
    simulate: BUMP_SIM ? machine.jolt : undefined,
    sign: sign
      ? {
          title: bumpCopy.sign.title,
          scene: sign.scene,
          number: sign.number,
          spoken: bumpCopy.sign.spoken(signScenes[sign.scene]?.name ?? '', sign.number),
          same: { label: bumpCopy.sign.same, onPress: () => machine.answer(true), pending: stage === 'agreed' },
          different: { label: bumpCopy.sign.different, onPress: () => machine.answer(false) },
          note: stage === 'agreed' ? bumpCopy.sign.agreed : bumpCopy.sign.compare,
        }
      : null,
    impact,
    myFace: profile?.avatar ?? 0,
    reduceMotion,
  };
}
