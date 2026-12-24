// The guided tour's data and actions. What it says and when each part shows: steps.ts.
//
//   useTour()        the overlay (Tour.tsx, mounted once in app/(tabs)/_layout.tsx). It starts a
//                    part by itself, switches tabs while a replay runs, and tells the server.
//   useTourStage()   TourStage (around the tab screens): hidden (the tour shows), onPassTap().
//   useReplayTour()  Settings' row: label, replay().
//
// A part is seen when it ends: "Got it", Done, or "Skip tour", which ends the others too. That is
// kept on this device (tourDone.ts), and api.markTourDone() tells the account's other devices; a
// call that failed is sent again when the app is online. A replay lives in memory only and marks
// nothing.
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { router, usePathname, type Href } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

import { useAnyPopupOpen } from '@/components/openPopups';
import { useMyProfile } from '@/features/auth/profileQuery';
import { useSession } from '@/features/auth/session';
import { arrivalStore, pendingConnectStore } from '@/features/meet/pendingConnect';
import { isSomeoneArriving } from '@/features/network/useArrivals';
import { aboutStore } from '@/features/onboarding/about';
import type { MyProfile } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { nav, routes } from '@/lib/nav';
import { useIsOnline } from '@/lib/online';
import { queryKeys } from '@/lib/queryKeys';
import { createStore, useStore } from '@/lib/store';

import {
  HINT_AFTER_MS,
  HINT_IDS,
  HINTS,
  hintFor,
  hintsLeft,
  isTourPath,
  needsServerMark,
  replaySteps,
  tourCopy,
  type HintId,
  type TourStep,
} from './steps';
import { targetDrawn } from './targets';
import { markSeenHere, useTourDoneHere } from './tourDone';

/** What is on screen: a part that came by itself, or a replay (hint null), at `at` of `steps`. */
type Run = { hint: HintId | null; steps: readonly TourStep[]; at: number };
const lastStep = (run: Run) => run.at >= run.steps.length - 1;

// In memory only (no persistKey): an app closed in a part shows that part again from its start.
// clearLocalStores() resets it on sign out.
const tourStore = createStore<{ run: Run | null }>({ run: null });

// One mark_tour_done at a time.
let marking: Promise<void> | null = null;

function sendMark(client: QueryClient, userId: string): Promise<void> {
  marking ??= api
    .markTourDone()
    .then((at) => {
      client.setQueryData<MyProfile | null>(queryKeys.myProfile(userId), (p) => (p ? { ...p, tour_done_at: at } : p));
    })
    .catch(() => {
      // Offline or failed: this device remembers; useTour sends it again.
    })
    .finally(() => {
      marking = null;
    });
  return marking;
}

/** Next, Back and Skip tour, shared by the card and the cut-out. */
function useTourActions() {
  const { userId } = useSession();

  const end = useCallback(
    (seen: readonly HintId[]) => {
      tourStore.set({ run: null });
      if (userId && seen.length > 0) markSeenHere(userId, seen);
    },
    [userId],
  );
  const next = useCallback(() => {
    const { run } = tourStore.get();
    if (!run) return;
    if (lastStep(run)) end(run.hint ? [run.hint] : []);
    else tourStore.set({ run: { ...run, at: run.at + 1 } });
  }, [end]);
  const back = useCallback(() => {
    const { run } = tourStore.get();
    if (run && run.at > 0) tourStore.set({ run: { ...run, at: run.at - 1 } });
  }, []);
  // The last step has nothing to skip: Escape and Android's back are "Done" or "Got it" there.
  const skip = useCallback(() => {
    const { run } = tourStore.get();
    if (run) end(run.hint === null ? [] : lastStep(run) ? [run.hint] : HINT_IDS);
  }, [end]);

  return { next, back, skip };
}

/** The tour is on screen: on a tab root, and never over a popup. */
function useShowing(): boolean {
  const { run } = useStore(tourStore);
  const { status } = useSession();
  const path = usePathname();
  const popup = useAnyPopupOpen();
  return run !== null && status === 'ready' && isTourPath(path) && !popup;
}

/**
 * Is something else asking for the person on this visit to this tab? A popup that was open counts
 * until they leave the tab: what comes right after another question is one too many.
 */
function useBusyVisit(path: string): () => boolean {
  const popup = useAnyPopupOpen();
  const interrupted = useRef(false);
  useEffect(() => {
    interrupted.current = false;
  }, [path]);
  useEffect(() => {
    if (popup) interrupted.current = true;
  }, [popup, path]);
  return useCallback(() => {
    const kept = pendingConnectStore.get();
    // Somebody who takes their place on the map comes first, and the words about it.
    return interrupted.current || isSomeoneArriving() || arrivalStore.get() || (kept !== null && kept.askedAt === null) || aboutStore.get() !== null;
  }, []);
}

export type TourModel = {
  showing: boolean;
  stepIndex: number;
  /** null: a part with one step. */
  count: string | null;
  title: string;
  sentence: string;
  nextLabel: string;
  /** null on the first step: no Back. */
  backLabel: string | null;
  /** null on the last step: "Done" (or "Got it") ends it just the same. */
  skipLabel: string | null;
  /** The step's tab is the one on screen (else the tour is switching to it). */
  onStepPath: boolean;
  targets: TourStep['targets'];
  tap: TourStep['tap'];
  scroller: TourStep['scroller'];
  next: () => void;
  back: () => void;
  skip: () => void;
};

export function useTour(): TourModel {
  const { status, userId, profile } = useSession();
  const profileQuery = useMyProfile(userId);
  const { read, here } = useTourDoneHere();
  const { run } = useStore(tourStore);
  const path = usePathname();
  const client = useQueryClient();
  const online = useIsOnline();
  const actions = useTourActions();
  const showing = useShowing();
  const busy = useBusyVisit(path);

  const tourDoneAt = profile ? profile.tour_done_at : undefined;
  const left = hintsLeft(userId, tourDoneAt, here);
  const hint = hintFor({
    onboarded: status === 'ready' && profile !== null,
    profileFetch: profileQuery.fetchStatus,
    localRead: read,
    left,
    running: run !== null,
    busy: false, // asked at the moment it would start, below
    path,
  });
  // The first request, or the first person met, can come while the person looks at the tab: ask
  // again until the target is there. Costs nothing while no view is registered for it.
  useEffect(() => {
    if (!hint) return undefined;
    const steps = HINTS[hint];
    const timer = setInterval(() => {
      if (busy()) return;
      void targetDrawn(steps[0].targets).then((drawn) => {
        if (drawn && !busy()) tourStore.set((s) => (s.run ? s : { run: { hint, steps, at: 0 } }));
      });
    }, HINT_AFTER_MS);
    return () => clearInterval(timer);
  }, [busy, hint]);

  // A part ends without a word when another device or browser tab ended it, and when the person
  // is taken to another tab: it comes again the next time they are there.
  const step = run?.steps[run.at] ?? HINTS.meet[0];
  const hintRun = run?.hint ?? null;
  const over = hintRun !== null && (!left.includes(hintRun) || (isTourPath(path) && path !== step.path));
  useEffect(() => {
    if (over) tourStore.set((s) => (s.run?.hint ? { run: null } : s));
  }, [over]);

  const mark = online && status === 'ready' && needsServerMark(userId, tourDoneAt, here);
  useEffect(() => {
    if (mark && userId) void sendMark(client, userId);
  }, [client, mark, userId]);

  // A replay switches tabs itself. Off the tab roots (Your profile, a chat, Scan, a code link) it
  // waits, hidden, and goes on when the person comes back.
  const replaying = run !== null && run.hint === null;
  useEffect(() => {
    if (replaying && isTourPath(path) && path !== step.path) router.navigate(step.path as Href);
  }, [path, replaying, step.path]);

  const at = run?.at ?? 0;
  const of = run?.steps.length ?? 1;
  const last = at === of - 1;
  return {
    showing: showing && !over,
    stepIndex: at,
    count: tourCopy.count(at, of),
    title: step.title,
    sentence: step.sentence,
    nextLabel: of === 1 ? tourCopy.gotIt : last ? tourCopy.done : tourCopy.next,
    backLabel: at === 0 ? null : tourCopy.back,
    skipLabel: last ? null : tourCopy.skip,
    onStepPath: path === step.path,
    targets: step.targets,
    tap: step.tap,
    scroller: step.scroller,
    ...actions,
  };
}

/** TourStage: hide the screens from screen readers while the tour shows; a tap in a `pass` cut-out moves on. */
export function useTourStage(): { hidden: boolean; onPassTap: () => void } {
  const { next } = useTourActions();
  return { hidden: useShowing(), onPassTap: next };
}

/** Settings: "Replay tour" walks through everything from the start, on Meet. */
export function useReplayTour(): { label: string; replay: () => void } {
  const client = useQueryClient();
  const replay = useCallback(() => {
    // Not known: every step; one without its target shows its card alone.
    const people = client.getQueryData<readonly unknown[]>(queryKeys.network);
    tourStore.set({ run: { hint: null, steps: replaySteps(people?.length !== 0), at: 0 } });
    // Settings sits above the tabs, whatever else lies between.
    nav.dismissTo(routes.meet);
  }, [client]);
  return { label: tourCopy.replay, replay };
}
