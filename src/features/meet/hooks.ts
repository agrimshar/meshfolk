// Meet: my live code, scanning, the /c/<token> link, the Connected popup.
//
// ─── Reference for screen writers ───────────────────────────────────────────────────────
// useMeet()                Meet (05, 15, 17, 36, 54, 55). { title ("Meet your first person."
//                          while I have no connections, else "Your code."), subtitle ("Show
//                          them your code, or scan theirs." on first run, else null), code
//                          (see useMyCode), scanLabel "Scan", openScan(), connected
//                          (ConnectedVM for the Connected popup, or null), closeConnected(),
//                          sayHello() (opens the first-hello chat, frame 18), sayHelloPending,
//                          expired ({ title ("That code has expired", or null for a line
//                          with no title: show no title), body, action "Scan again" } after a
//                          link that did not work, or null), closeExpired(), scanAgain() }.
//                          Also raises screen brightness while focused. A connection opens
//                          the Connected popup once per phone, also after a reload.
// useMyCode(active)        Inside useMeet. { link (put in <QRFrame link>; null only before
//                          the first code, after a failed load, or if the next code is late:
//                          keep the space empty), secondsLeft (0..60, for <QRFrame
//                          secondsLeft>), fraction (0..1, <CountdownRing>), countdownText
//                          "New code in 42s", announcement (say once when a code appears),
//                          error (line or null) }. The next code loads 3 s before zero, so
//                          link changes straight from one code to the next at zero (the new
//                          one starts near 57s), and at once when my code is scanned.
// useScanner()             Scan (16, 48). { phase ('scanning' | 'connecting' | 'expired' |
//                          'error'), onBarcodeScanned (pass to <CameraView>; undefined while
//                          not scanning), barcodeScannerSettings, hint "Point at their
//                          code.", cameraLabel, closeLabel "Close camera", close() (back to
//                          Meet; to Meet also when Scan was opened by link), expired
//                          ({ title, body, action }), error (line or null), scanAgain() }.
//                          Success shows the Connected popup with a haptic and goes back to
//                          Meet if Scan is still open. The status bar is light while Scan has
//                          focus and goes back to the app's when it loses it.
// useCameraAccess()        Scan and Camera off (47). { status ('checking' | 'granted' |
//                          'off': refused, or the prompt was dismissed), copy (title, body,
//                          openSettings, showMyCode), openSettings(), showMyCode() (back to
//                          Meet) }. Reads the permission again on return from Settings.
// useConnectLink(token)    /c/[token] (web link, meshfolk://c/<token>). A link never connects
//                          by itself. Signed in: { phase 'confirm', confirm } where confirm
//                          spreads into <ConfirmPopup confirmVariant="primary"> ("Connect
//                          with this person?", "Connect", "Not now"; loading while the
//                          redeem runs, and closing does nothing then). "Connect" lands on
//                          Meet with the Connected popup or the problem popup; closing goes
//                          to Network. Inside a frame on the web: phase 'nothing' (show the
//                          ground, no popup). Signed out or onboarding: keeps the token and
//                          goes to Sign in (or the name step); once ready, the person comes
//                          back here to confirm (after 60 s: "That code has expired" on
//                          Meet). phase: 'waiting' | 'confirm' | 'connecting' | 'nothing';
//                          the screen shows only the ground behind the popup.
// ────────────────────────────────────────────────────────────────────────────────────────
import { useCameraPermissions } from 'expo-camera';
import * as Brightness from 'expo-brightness';
import { useFocusEffect } from 'expo-router';
import { setStatusBarStyle } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Platform } from 'react-native';

import { useSession } from '@/features/auth/session';
import { openDirectChat } from '@/features/chat/open';
import { useNetworkQuery } from '@/features/network/queries';
import { api } from '@/lib/backend';
import { CODE_EXPIRED, describeError, errorCode, errorText, type ShownError } from '@/lib/errors';
import { appEvents } from '@/lib/events';
import { connectUrl } from '@/lib/links';
import { nav, routes } from '@/lib/nav';
import { useStore } from '@/lib/store';
import { useTheme } from '@/theme';

import { closeConnected, connectedStore, linkProblemStore, showConnected } from './connected';
import {
  CODE_LIFETIME_S,
  codeTick,
  connectLinkStep,
  countdownAnnouncement,
  countdownText,
  localExpiry,
  meetCopy,
  parseConnectToken,
  secondsLeft as secondsLeftAt,
  type ConnectedVM,
} from './model';
import { pendingConnectStore, redeemAndShow, savePendingConnect } from './pendingConnect';

export type { ConnectedVM, TagVM } from './model';

export type MyCodeModel = {
  link: string | null;
  secondsLeft: number;
  fraction: number;
  countdownText: string;
  announcement: string;
  error: string | null;
};

/**
 * My live code. Runs only while `active` (Meet focused and the app in the foreground);
 * otherwise it drops the code so a stale one is never shown on return.
 */
export function useMyCode(active: boolean): MyCodeModel {
  const [state, setState] = useState<{ code: { token: string; expiry: number } | null; error: string | null }>({
    code: null,
    error: null,
  });
  const [now, setNow] = useState(() => Date.now());

  // One loop per active spell: load a code, tick every second, load the next code 3 s before
  // the switch (codeTick in model.ts), switch with 1 s left so a dying code is never on screen,
  // and back off after a failure. The link is null only before the first code, after a failed
  // load, or when the next code is late.
  useEffect(() => {
    if (!active) return undefined;
    type Code = { token: string; expiry: number };
    let stopped = false;
    let loading = false;
    let retryAt = 0;
    let lastError: string | null = null;
    let current: Code | null = null;
    let next: Code | null = null;

    const show = () => setState({ code: current, error: current ? null : lastError });

    const load = () => {
      if (loading || stopped) return;
      loading = true;
      api
        .createQrToken()
        .then((t) => {
          if (stopped) return;
          const code = { token: t.token, expiry: localExpiry(t.expires_at, Date.now()) };
          lastError = null;
          if (current) {
            next = code; // Held until the switch.
          } else {
            current = code;
            show();
          }
        })
        .catch((e: unknown) => {
          if (stopped) return;
          lastError = errorText(e, 'code');
          // Back off: rate_limited needs a pause; offline retries when the tick comes round.
          retryAt = Date.now() + (errorCode(e) === 'rate_limited' ? 20000 : 5000);
          // A failed early load leaves the code on screen; its line shows at the switch.
          if (!current) show();
        })
        .finally(() => {
          loading = false;
        });
    };
    // The code on screen is done (its time is up, or it was scanned): the next one, or nothing.
    const advance = () => {
      current = next;
      next = null;
      show();
      if (!current && Date.now() >= retryAt) load();
    };

    load();
    const tick = setInterval(() => {
      const t = Date.now();
      setNow(t);
      const step = codeTick({
        left: current ? secondsLeftAt(current.expiry, t) : null,
        hasNext: next !== null,
        loading,
        retryDue: t >= retryAt,
      });
      if (step === 'advance') advance();
      else if (step === 'load' || step === 'prefetch') load();
    }, 1000);
    // The moment my code is scanned it is used up: switch at once.
    const off = appEvents.connected.on(({ source }) => {
      if (source === 'notification') advance();
    });
    return () => {
      stopped = true;
      clearInterval(tick);
      off();
      // Leaving Meet drops the code, so a stale one is never shown on return.
      setState({ code: null, error: null });
    };
  }, [active]);

  const code = active ? state.code : null;
  const left = code ? secondsLeftAt(code.expiry, now) : 0;

  return {
    link: code ? connectUrl(code.token) : null,
    secondsLeft: left,
    fraction: left / CODE_LIFETIME_S,
    countdownText: countdownText(left),
    announcement: countdownAnnouncement(left),
    error: active ? state.error : null,
  };
}

/** True while this screen is focused and the app is in the foreground. */
function useActiveFocus(): boolean {
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setForeground(s === 'active'));
    return () => sub.remove();
  }, []);
  return focused && foreground;
}

/** Full brightness while Meet is open, restored on leaving (QRFrame README). Native only. */
function useFullBrightness(active: boolean) {
  useEffect(() => {
    if (!active || Platform.OS === 'web') return undefined;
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
      if (Platform.OS === 'android') void Brightness.restoreSystemBrightnessAsync().catch(() => undefined);
      else if (previous !== null) void Brightness.setBrightnessAsync(previous).catch(() => undefined);
    };
  }, [active]);
}

export type MeetModel = {
  title: string;
  subtitle: string | null;
  code: MyCodeModel;
  scanLabel: string;
  openScan: () => void;
  connected: ConnectedVM | null;
  closeConnected: () => void;
  sayHello: () => void;
  sayHelloPending: boolean;
  sayHelloError: string | null;
  expired: { title: string | null; body: string; action: string; closeLabel: string } | null;
  closeExpired: () => void;
  scanAgain: () => void;
};

/** Meet (05, 15) with the Connected popup (17) and the expired-link popup. */
export function useMeet(options: { active?: boolean } = {}): MeetModel {
  const focused = useActiveFocus();
  const active = options.active ?? focused;
  const code = useMyCode(active);
  useFullBrightness(active);
  const network = useNetworkQuery();
  const connected = useStore(connectedStore);
  const problem = useStore(linkProblemStore);
  const [helloPending, setHelloPending] = useState(false);
  const [helloError, setHelloError] = useState<string | null>(null);

  const firstRun = network.data !== undefined && network.data.length === 0;

  return {
    title: firstRun ? meetCopy.firstTitle : meetCopy.title,
    subtitle: firstRun ? meetCopy.firstSub : null,
    code,
    scanLabel: meetCopy.scan,
    openScan: () => nav.push(routes.scan),
    connected,
    closeConnected,
    sayHello: () => {
      if (!connected || helloPending) return;
      setHelloPending(true);
      setHelloError(null);
      void openDirectChat(connected.contactId, closeConnected).then((e) => {
        setHelloPending(false);
        setHelloError(e);
      });
    },
    sayHelloPending: helloPending,
    sayHelloError: helloError,
    expired: problem
      ? {
          // The problem's own title ("That code has expired"); null for a line without one
          // (offline, server trouble), which the popup shows with no title.
          title: problem.title,
          body: problem.message,
          action: meetCopy.expired.action,
          closeLabel: meetCopy.expired.close,
        }
      : null,
    closeExpired: () => linkProblemStore.set(null),
    scanAgain: () => {
      linkProblemStore.set(null);
      nav.push(routes.scan);
    },
  };
}

export type ScannerPhase = 'scanning' | 'connecting' | 'expired' | 'error';

export type ScannerModel = {
  phase: ScannerPhase;
  onBarcodeScanned: ((result: { data: string }) => void) | undefined;
  barcodeScannerSettings: { barcodeTypes: ['qr'] };
  hint: string;
  cameraLabel: string;
  closeLabel: string;
  close: () => void;
  expired: { title: string; body: string; action: string; closeLabel: string };
  error: string | null;
  scanAgain: () => void;
};

/** The camera (16) and "That code has expired" (48). */
export function useScanner(): ScannerModel {
  const [phase, setPhase] = useState<ScannerPhase>('scanning');
  const [problem, setProblem] = useState<ShownError | null>(null);
  // The camera reports the same code many times a second: a ref stops repeats at once.
  const busy = useRef(false);
  const lastFailed = useRef<{ token: string; at: number } | null>(null);
  // Scan may close (Close camera) while a redeem is in flight; then Meet is already showing.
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
      };
    }, [appBarStyle]),
  );

  const onScanned = useCallback((result: { data: string }) => {
    if (busy.current) return;
    const token = parseConnectToken(result.data);
    if (!token) return; // Not a meshfolk code: keep scanning.
    const failed = lastFailed.current;
    if (failed && failed.token === token && Date.now() - failed.at < 5000) return;
    busy.current = true;
    setPhase('connecting');
    api
      .redeemQrToken(token)
      .then((contact) => {
        showConnected(contact);
        // Meet shows the Connected popup. Go back only if Scan is still open.
        if (focused.current) nav.back(routes.meet);
      })
      .catch((e: unknown) => {
        lastFailed.current = { token, at: Date.now() };
        const shown = describeError(e, 'scan');
        setProblem(shown);
        setPhase(errorCode(e) === 'not_allowed' || errorCode(e) === 'invalid_input' ? 'expired' : 'error');
      })
      .finally(() => {
        busy.current = false;
      });
  }, []);

  return {
    phase,
    onBarcodeScanned: phase === 'scanning' ? onScanned : undefined,
    barcodeScannerSettings: { barcodeTypes: ['qr'] },
    hint: meetCopy.scanHint,
    cameraLabel: meetCopy.cameraLabel,
    closeLabel: meetCopy.closeCamera,
    close: () => nav.back(routes.meet),
    expired: {
      title: meetCopy.expired.title,
      body: meetCopy.expired.body,
      action: meetCopy.expired.action,
      closeLabel: meetCopy.expired.close,
    },
    error: phase === 'error' ? (problem?.message ?? null) : null,
    scanAgain: () => {
      setProblem(null);
      setPhase('scanning');
    },
  };
}

export type CameraAccessModel = {
  status: 'checking' | 'granted' | 'off';
  copy: typeof meetCopy.cameraOff;
  openSettings: () => void;
  showMyCode: () => void;
};

/** Camera permission for Scan; "Camera access is off" (47) when refused. */
export function useCameraAccess(): CameraAccessModel {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const requesting = useRef(false);
  const [asked, setAsked] = useState(false);

  // Ask once, on arrival. The answer updates `permission`.
  useEffect(() => {
    if (!permission || permission.granted || requesting.current || !permission.canAskAgain) return;
    requesting.current = true;
    void requestPermission().finally(() => setAsked(true));
  }, [permission, requestPermission]);

  // Back from Settings (Open Settings): read the permission again, so access turned on there
  // shows the camera without leaving Scan.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') void getPermission().catch(() => undefined);
    });
    return () => sub.remove();
  }, [getPermission]);

  // Off: refused for good, or asked once and not granted (a dismissed prompt leaves the
  // status 'undetermined', and Scan would stay on 'checking').
  let status: CameraAccessModel['status'] = 'checking';
  if (permission?.granted) status = 'granted';
  else if (permission && (!permission.canAskAgain || asked)) status = 'off';

  return {
    status,
    copy: meetCopy.cameraOff,
    openSettings: () => {
      // The browser has no settings page to open: ask again (the browser may show its prompt).
      if (Platform.OS === 'web') void requestPermission();
      else void Linking.openSettings();
    },
    showMyCode: () => nav.back(routes.meet),
  };
}

/** On the web: is this page inside a frame on another page? (A frame could trick a press.) */
function isFramed(): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return false;
  try {
    return window.top !== window.self;
  } catch {
    return true;
  }
}

export type ConnectLinkModel = {
  /**
   * 'waiting' (session not known, or on its way to Sign in), 'confirm' (show the popup),
   * 'connecting' ("Connect" pressed, redeem in flight), 'nothing' (framed: plain ground only).
   */
  phase: 'waiting' | 'confirm' | 'connecting' | 'nothing';
  /** Spread into <ConfirmPopup>: visible, title, body, confirmLabel, cancelLabel, loading, onConfirm, onClose. */
  confirm: {
    visible: boolean;
    title: string;
    body: string;
    confirmLabel: string;
    cancelLabel: string;
    loading: boolean;
    onConfirm: () => void;
    onClose: () => void;
  };
};

/**
 * /c/[token]: a scanned code opened as a link (phone camera, web build, meshfolk://c/<token>).
 * A link never connects by itself: signed in, the person confirms first, and only "Connect"
 * redeems. See connectLinkStep in model.ts for every case.
 */
export function useConnectLink(token: string | undefined): ConnectLinkModel {
  const { status } = useSession();
  const [framed] = useState(isFramed);
  const [connecting, setConnecting] = useState(false);
  const handled = useRef(false);
  const parsed = token ? parseConnectToken(token) : null;
  const step = connectLinkStep({ token: parsed, framed, session: status });

  useEffect(() => {
    if (handled.current || (step !== 'keep' && step !== 'invalid')) return;
    handled.current = true;
    if (step === 'invalid') {
      // Not a code: no request. Signed in, Meet says so; else on to sign in.
      if (status === 'ready') {
        linkProblemStore.set(CODE_EXPIRED);
        nav.replace(routes.meet);
      } else {
        nav.replace(status === 'needsOnboarding' ? routes.name : routes.signIn);
      }
      return;
    }
    // Signed out or still onboarding: keep the code; once ready the person gets the confirm.
    if (parsed) savePendingConnect(parsed);
    nav.replace(status === 'needsOnboarding' ? routes.name : routes.signIn);
  }, [step, parsed, status]);

  const copy = meetCopy.connectLink;
  return {
    phase: step === 'confirm' ? (connecting ? 'connecting' : 'confirm') : step === 'nothing' ? 'nothing' : 'waiting',
    confirm: {
      visible: step === 'confirm',
      title: copy.title,
      body: copy.body,
      confirmLabel: copy.confirm,
      cancelLabel: copy.cancel,
      loading: connecting,
      onConfirm: () => {
        if (connecting || !parsed || step !== 'confirm') return;
        setConnecting(true);
        // Lands on Meet with the Connected popup, or with the usual problem popup.
        void redeemAndShow(parsed).finally(() => setConnecting(false));
      },
      // "Not now", the close button, the scrim, Escape, Android back. Ignored while connecting.
      onClose: () => {
        if (connecting) return;
        pendingConnectStore.reset();
        nav.replace(routes.network);
      },
    },
  };
}
