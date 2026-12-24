// Meet, for the screens. Every word, state and action comes from here.
//
// useMeet()           Meet: the title (first run, "You're in." for someone who joined from a code that is
//                     over, else "Your code."), my live code, Scan, and a note about my code.
// useMyCode()         (in useMeet) The code on screen, its seconds and its error line. useMyCode.ts.
// useScanner()        Scan: reads one code, shows who it was on a card, and waits for "Next person".
// useCameraAccess()   Scan: the camera's permission.
// useBump()           The bump: arm, impact, "Same on both phones?" (bumpMachine.ts).
// useConnectLink()    /c/<token>, a code opened as a link: join, ask, wait. pendingConnect.ts keeps it.
// useMeetPopups()     What comes up over any screen (MeetPopups): Connected, Good to see you again,
//                     "Nora scanned your code".
import * as Brightness from 'expo-brightness';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect } from 'react';
import { Platform } from 'react-native';

import { useNetworkQuery } from '@/features/network/queries';
import { nav, routes } from '@/lib/nav';
import { useStore } from '@/lib/store';

import { prepareChime, unlockChime } from './chime';
import { clearCodeNote, codeNoteStore, connectedStore } from './connected';
import { linkCopy } from './linkModel';
import { meetCopy } from './model';
import { arrivalStore } from './pendingConnect';
import { useActiveFocus } from './useActiveFocus';
import { useMyCode, type MyCodeModel } from './useMyCode';

export type { ConnectedVM, MetAgainVM, ScannedVM, TagVM } from './model';
export { useBump, type BumpModel } from './useBump';
export { useCameraAccess, type CameraAccessModel } from './useCameraAccess';
export { useConnectLink, type ConnectLinkModel } from './useConnectLink';
export { useMeetPopups, type MeetPopupsModel } from './useMeetPopups';
export { useMyCode, type MyCodeModel } from './useMyCode';
export { useScanner, type ScannerModel } from './useScanner';

/**
 * Full brightness while Meet is open, restored on leaving (QRFrame README). Native only. Android gives
 * the screen back to the phone by itself; only iOS needs the brightness of before. Android is not asked
 * for it either: with automatic brightness on that can fail, and the code would stay dim.
 */
function useFullBrightness(active: boolean) {
  useEffect(() => {
    if (!active || Platform.OS === 'web') return undefined;
    if (Platform.OS === 'android') {
      void Brightness.setBrightnessAsync(1).catch(() => undefined);
      return () => void Brightness.restoreSystemBrightnessAsync().catch(() => undefined);
    }
    let previous: number | null = null;
    let cancelled = false;
    void Brightness.getBrightnessAsync()
      .then((value) => {
        if (cancelled) return;
        previous = value;
        return Brightness.setBrightnessAsync(1);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (previous !== null) void Brightness.setBrightnessAsync(previous).catch(() => undefined);
    };
  }, [active]);
}

export type MeetModel = {
  title: string;
  /** In place of the title where large text leaves room for one line only. */
  shortTitle: string;
  /** One line under the title, or null. */
  subtitle: string | null;
  code: MyCodeModel;
  scanLabel: string;
  scanHint: string;
  openScan: () => void;
  /** A line about my own code, once: scanned by someone I know, or just opened. Call noteShown() after showing it. */
  note: string | null;
  noteShown: () => void;
};

/** Meet (05, 15). `active` is for the harness, which has no focus of its own. */
export function useMeet(options: { active?: boolean } = {}): MeetModel {
  const focus = useActiveFocus();
  const active = options.active ?? focus.active;
  const code = useMyCode(active, focus.since);
  useFullBrightness(active);
  // Load the chime now; on the web the first tap anywhere unlocks it (F12).
  useEffect(() => {
    prepareChime();
  }, []);
  const network = useNetworkQuery();
  const connected = useStore(connectedStore);
  const arrived = useStore(arrivalStore);
  // "You're in." is said until they have met someone or gone elsewhere.
  useEffect(() => {
    if (connected) arrivalStore.set(false);
  }, [connected]);
  useFocusEffect(useCallback(() => () => arrivalStore.set(false), []));

  const firstRun = network.data !== undefined && network.data.length === 0;
  const words = arrived
    ? { title: linkCopy.arrival.title, subtitle: linkCopy.arrival.sub }
    : firstRun
      ? { title: meetCopy.firstTitle, subtitle: meetCopy.firstSub }
      : { title: meetCopy.title, subtitle: null };

  return {
    ...words,
    shortTitle: arrived ? linkCopy.arrival.title : meetCopy.title,
    code,
    scanLabel: meetCopy.scan,
    scanHint: meetCopy.scanSpoken,
    openScan: () => {
      unlockChime(); // the tap on Scan lets the web play the chime later
      nav.push(routes.scan);
    },
    note: useStore(codeNoteStore),
    noteShown: clearCodeNote,
  };
}
