import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { useAnyPopupOpen } from '@/components/openPopups';
import { useOpenDirectChat } from '@/features/chat/open';
import { api } from '@/lib/backend';
import { describeError, errorCode } from '@/lib/errors';
import { appEvents } from '@/lib/events';
import { nav, routes } from '@/lib/nav';
import { useTheme } from '@/theme';

import { unlockChime } from './chime';
import { noteMet, showRedeemResult } from './connected';
import { createForeignWatch } from './foreignCode';
import { meetCopy, parseConnectToken, scannedVM, type ScannedVM } from './model';
import { useTie, type TieModel } from './useTie';

/** After a code that did not work, the same code is not tried again for this long. */
const SAME_CODE_MS = 5_000;

export type ScannerPhase = 'scanning' | 'connecting' | 'met' | 'problem';

export type ScannerModel = {
  phase: ScannerPhase;
  /** For <CameraView>; undefined while no code should be read. */
  onBarcodeScanned: ((result: { data: string }) => void) | undefined;
  barcodeScannerSettings: { barcodeTypes: ['qr'] };
  hint: string;
  /** Under the viewfinder: "It connects as soon as it reads.", or that this code is not one of ours. */
  caption: string;
  /** `caption` says that this code is not one of ours: it is news, so it is said, and shown where the caption had no room. */
  foreign: boolean;
  /** "Show my code": back to Meet. */
  showMyCode: { label: string; onPress: () => void };
  /** The flashlight; null on the web. Off again whenever Scan loses focus. */
  torch: { on: boolean; label: string; toggle: () => void } | null;
  close: { label: string; onPress: () => void };
  /** `met`: who it was, on a card over the camera, which stays open. */
  met: {
    person: ScannedVM;
    /** The two of us, tied; null for someone I know already. */
    tie: TieModel | null;
    next: { label: string; onPress: () => void };
    chat: { label: string; spoken: string; onPress: () => void; pending: boolean };
    error: string | null;
  } | null;
  /** `problem`: a code that no longer works (with a title), or no answer (without one). */
  problem: { title: string | null; body: string; action: string } | null;
  scanAgain: () => void;
};

/** The camera (16, 48): one code at a time, and person after person without leaving it. */
export function useScanner(): ScannerModel {
  const [phase, setPhase] = useState<ScannerPhase>('scanning');
  const [torchOn, setTorchOn] = useState(false);
  const [met, setMet] = useState<ScannedVM | null>(null);
  const [problem, setProblem] = useState<ScannerModel['problem']>(null);
  const [foreign, setForeign] = useState(false);
  const [other] = useState(() => createForeignWatch(setForeign));
  useEffect(() => other.clear, [other]);
  const tie = useTie(met?.fresh ? met : null);
  const chat = useOpenDirectChat();
  const behindPopup = useAnyPopupOpen();
  // The camera reports the same code many times a second: a ref stops repeats at once.
  const busy = useRef(false);
  /** Codes that worked: their phone shows one for a moment longer, and it must not read as a bad code. */
  const used = useRef(new Set<string>());
  const lastFailed = useRef<{ token: string; at: number } | null>(null);
  /** A code we sent and got no answer about. It may have connected us all the same. */
  const unanswered = useRef<string | null>(null);
  /** Whom I scanned here. Word of them may come late, and says nothing about the next code. */
  const scanned = useRef(new Set<string>());
  /** The server said that somebody else connected with me since the last code was sent. */
  const news = useRef(false);
  // Scan may close while a redeem is in flight; then the popup says who it was.
  const focused = useRef(false);
  // The camera's status bar is light in both themes. Each Screen's <StatusBar> joins a stack
  // where the last mounted wins, whatever has focus, so a Scan still mounted under another
  // screen would keep it light: set it on focus, and give back the app's on blur.
  const appBarStyle = useTheme().scheme === 'dark' ? 'light' : 'dark';
  useFocusEffect(
    useCallback(() => {
      focused.current = true;
      setStatusBarStyle('light');
      return () => {
        focused.current = false;
        setStatusBarStyle(appBarStyle);
        setTorchOn(false);
        other.clear();
      };
    }, [appBarStyle, other]),
  );

  // It did, says the server when the line is back: "You're offline" makes room for the Connected popup.
  useEffect(
    () =>
      appEvents.connected.on(({ contactId, outcome }) => {
        if (outcome === 'already' || scanned.current.has(contactId)) return;
        news.current = true;
        if (unanswered.current === null) return;
        used.current.add(unanswered.current);
        unanswered.current = null;
        setPhase((now) => (now === 'problem' ? 'scanning' : now));
      }),
    [],
  );

  const onScanned = useCallback(({ data }: { data: string }) => {
    if (busy.current || !focused.current) return;
    const token = parseConnectToken(data);
    if (!token) return other.saw(Date.now());
    if (used.current.has(token)) return; // It did its work.
    const failed = lastFailed.current;
    if (failed && failed.token === token && Date.now() - failed.at < SAME_CODE_MS) return;
    busy.current = true;
    news.current = false;
    other.clear();
    setPhase('connecting');
    api
      .redeemQrToken(token)
      .then((result) => {
        used.current.add(token);
        scanned.current.add(result.contact.id);
        if (!focused.current) {
          showRedeemResult(result);
          setPhase('scanning');
          return;
        }
        noteMet(result);
        setMet(scannedVM(result));
        setPhase('met');
      })
      .catch((e: unknown) => {
        lastFailed.current = { token, at: Date.now() };
        const { title, body, action } = meetCopy.expired;
        const over = errorCode(e) === 'not_allowed' || errorCode(e) === 'invalid_input';
        // The Connected popup is up already, or the code was used up by our own first try and the
        // popup is on its way. Never "That code has expired" to somebody it just connected.
        if (news.current || (over && unanswered.current === token)) {
          used.current.add(token);
          setPhase('scanning');
          return;
        }
        if (errorCode(e) === 'network') unanswered.current = token;
        setProblem(over ? { title, body, action } : { title: null, body: describeError(e, 'scan').message, action });
        setPhase('problem');
      })
      .finally(() => {
        busy.current = false;
      });
  }, [other]);

  const again = () => {
    unlockChime(); // a press, so the web may play the next chime
    chat.clearError();
    setPhase('scanning');
  };

  return {
    phase,
    onBarcodeScanned: phase === 'scanning' && !behindPopup ? onScanned : undefined,
    barcodeScannerSettings: { barcodeTypes: ['qr'] },
    hint: meetCopy.scanHint,
    caption: foreign ? meetCopy.scanForeign : meetCopy.scanCaption,
    foreign,
    showMyCode: { label: meetCopy.showMyCode, onPress: () => nav.back(routes.meet) },
    torch:
      Platform.OS === 'web'
        ? null
        : {
            on: torchOn,
            label: torchOn ? meetCopy.torchTurnOff : meetCopy.torchTurnOn,
            toggle: () => setTorchOn((on) => !on),
          },
    close: { label: meetCopy.closeCamera, onPress: () => nav.back(routes.meet) },
    met:
      phase === 'met' && met
        ? {
            person: met,
            tie,
            next: { label: meetCopy.next, onPress: again },
            chat: {
              label: met.chatLabel,
              spoken: met.chatAccessibilityLabel,
              onPress: () => chat.open(met.contactId, () => setPhase('scanning')),
              pending: chat.pendingId !== null,
            },
            error: chat.error,
          }
        : null,
    problem: phase === 'problem' ? problem : null,
    scanAgain: again,
  };
}
