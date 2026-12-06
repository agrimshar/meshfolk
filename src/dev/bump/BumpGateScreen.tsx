import Constants from 'expo-constants';
import { Accelerometer } from 'expo-sensors';
import { useEffect, useRef, useState } from 'react';
import { Platform, ScrollView, View } from 'react-native';

import { Button, Screen, Text } from '@/components';
import { haptics } from '@/lib/haptics';
import { useTheme } from '@/theme';

/** How long the walking test records. */
const WALK_MS = 30_000;
/** Time to start walking after the press, and the pause after any press: a tap jolts the phone. */
const LEAD_MS = 1_500;
const SETTLE_MS = 400;
/** Gate 0: the threshold is this many times the highest walking peak. */
const MARGIN = 1.3;
/** Gate 0 passes when this many of 10 bumps reach the threshold. */
const NEEDED = 9;

type Reading = { label: 'bump' | 'walk'; peak: number };

// Two phones of one model report the same name: a short tag per launch tells them apart.
const tag = Math.random().toString(36).slice(2, 6);
const device = `${Constants.deviceName ?? 'phone'} ${tag} (${Platform.OS} ${String(Platform.Version)})`;

/**
 * Development only (app/dev/bump.tsx): Gate 0 of the bump handoff. Shows the accelerometer's
 * magnitude `m` (in g), the jerk `j` (the change of `m` from one sample to the next, not
 * scaled by time) and its peak, and logs the readings that set the threshold T:
 * - "Mark bump" after each fist bump logs the highest `j` since the last press.
 * - "Walk 30 s" logs the highest `j` of 30 seconds of walking; one success haptic at the end.
 * Every reading also goes to the Metro log as `[bump-gate] {json}`, and once a second the
 * highest `j` of that second goes there as `[gate-live] {json}`, with or without a press.
 * The listener works on a ref; the screen redraws 10 times a second.
 */
export function BumpGateScreen() {
  const theme = useTheme();
  const live = useRef({ prev: null as number | null, m: 0, j: 0, peak: 0, peakAt: 0, held: 0, holdFrom: 0, samples: 0, second: 0 });
  const [sensor, setSensor] = useState('checking the sensor');
  const [view, setView] = useState({ m: 0, j: 0, peak: 0, held: 0, hz: 0 });
  const [readings, setReadings] = useState<Reading[]>([]);
  const [walkLeft, setWalkLeft] = useState<number | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

  useEffect(() => {
    const s = live.current;
    let alive = true;
    Accelerometer.isAvailableAsync()
      .then((available) => {
        console.log(`[bump-gate] ${JSON.stringify({ device, label: 'sensor', available })}`);
        if (alive) setSensor(available ? 'sensor on' : 'no motion sensor on this phone');
      })
      .catch((error: unknown) => {
        console.log(`[bump-gate] ${JSON.stringify({ device, label: 'sensor', error: String(error) })}`);
        if (alive) setSensor('sensor check failed');
      });
    Accelerometer.setUpdateInterval(10);
    const sub = Accelerometer.addListener(({ x, y, z }) => {
      const m = Math.sqrt(x * x + y * y + z * z);
      const j = s.prev === null ? 0 : Math.abs(m - s.prev);
      s.prev = m;
      s.m = m;
      s.j = j;
      s.samples += 1;
      const now = Date.now();
      if (j > s.peak || now - s.peakAt > 1000) {
        s.peak = j;
        s.peakAt = now;
      }
      if (now >= s.holdFrom && j > s.held) s.held = j;
      if (j > s.second) s.second = j;
    });
    let ticks = 0;
    let counted = 0;
    let hz = 0;
    let beat = 0;
    const redraw = setInterval(() => {
      ticks += 1;
      if (ticks % 10 === 0) {
        hz = s.samples - counted;
        counted = s.samples;
        console.log(`[gate-live] ${JSON.stringify({ tag, beat, hz, max: Number(s.second.toFixed(3)) })}`);
        beat += 1;
        s.second = 0;
      }
      setView({ m: s.m, j: s.j, peak: s.peak, held: s.held, hz });
    }, 100);
    const pending = timers.current;
    return () => {
      alive = false;
      sub.remove();
      clearInterval(redraw);
      pending.forEach(clearTimeout);
    };
  }, []);

  const restartHold = (afterMs: number) => {
    live.current.held = 0;
    live.current.holdFrom = Date.now() + afterMs;
  };

  const log = (label: Reading['label']) => {
    const peak = Number(live.current.held.toFixed(3));
    console.log(`[bump-gate] ${JSON.stringify({ device, label, peak, hz: view.hz })}`);
    setReadings((all) => [...all, { label, peak }]);
    restartHold(SETTLE_MS);
  };

  const startWalk = () => {
    restartHold(LEAD_MS);
    setWalkLeft(WALK_MS / 1000);
    for (let left = WALK_MS / 1000 - 1; left > 0; left -= 1) {
      timers.current.push(setTimeout(() => setWalkLeft(left), LEAD_MS + WALK_MS - left * 1000));
    }
    timers.current.push(
      setTimeout(() => {
        log('walk');
        setWalkLeft(null);
        haptics.success();
        // The haptic shakes the phone: keep it out of the next reading.
        restartHold(1000);
      }, LEAD_MS + WALK_MS),
    );
  };

  const reset = () => {
    console.log(`[bump-gate] ${JSON.stringify({ device, label: 'reset', peak: Number(live.current.held.toFixed(3)), hz: view.hz })}`);
    setReadings([]);
    restartHold(SETTLE_MS);
  };

  const bumps = readings.filter((r) => r.label === 'bump').map((r) => r.peak);
  const walks = readings.filter((r) => r.label === 'walk').map((r) => r.peak);
  const walkMax = walks.length > 0 ? Math.max(...walks) : null;
  const threshold = walkMax === null ? null : MARGIN * walkMax;
  const hits = threshold === null ? null : bumps.filter((b) => b >= threshold).length;
  const walking = walkLeft !== null;

  return (
    <Screen top={64} padX={24}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: theme.space[12], gap: theme.space[4] }}>
        <Text variant="display" accessibilityRole="header">
          Bump gate
        </Text>
        <Text variant="caption" color="onSurfaceVariant">
          {device} · {view.hz} samples a second · {sensor}
        </Text>

        <View style={{ gap: theme.space[1] }}>
          <Text variant="body">m {view.m.toFixed(2)} g</Text>
          <Text variant="body">j {view.j.toFixed(2)}</Text>
          <Text variant="body">peak (1 s) {view.peak.toFixed(2)}</Text>
          <Text variant="bodyStrong">since last press {view.held.toFixed(2)}</Text>
        </View>

        <Button
          label={`Mark bump ${bumps.length + 1}`}
          block
          haptic={false}
          disabled={walking}
          onPress={() => log('bump')}
        />
        <Button
          label={walking ? `Walking: ${walkLeft} s left` : 'Walk 30 s'}
          variant="outline"
          block
          disabled={walking}
          onPress={startWalk}
        />
        <Button label="Reset" variant="text" block disabled={walking} onPress={reset} />

        <View style={{ gap: theme.space[1] }}>
          <Text variant="bodyStrong">
            {threshold === null
              ? 'Walk first: the threshold comes from the walking peak.'
              : `Walk peak ${walkMax?.toFixed(2)} · T ${threshold.toFixed(2)} · ${hits} of ${bumps.length} bumps reach T${
                  bumps.length >= 10 ? (hits !== null && hits >= NEEDED ? ' · pass' : ' · fail') : ''
                }`}
          </Text>
          <Text variant="caption" color="onSurfaceVariant" selectable>
            {readings.length === 0
              ? 'No readings yet.'
              : readings.map((r, i) => `${i + 1}. ${r.label} ${r.peak.toFixed(2)}`).join('\n')}
          </Text>
        </View>
      </ScrollView>
    </Screen>
  );
}
