// The guided tour's data and actions (fixes handoff F17). Reference:
//
//   useTour()        the overlay (Tour.tsx, mounted once in app/(tabs)/_layout.tsx):
//                    showing; stepIndex, count ("2 of 6"), title, sentence; nextLabel
//                    ("Next", "Done" on the last step), backLabel (null on step 1),
//                    skipLabel ("Skip tour"); path, onStepPath, targets, tap ('pass' |
//                    'catch'), scroller; next(), back(), skip(). It also starts the tour by
//                    itself (shouldAutoStart, after AUTO_START_AFTER_MS on a tab root),
//                    switches tabs for each step, and sends mark_tour_done again when the
//                    server does not know yet.
//   useTourStage()   TourStage (around the tab screens): hidden (the tour shows), onPassTap().
//   useReplayTour()  Your profile's row: label ("Replay tour"), replay().
//
// Run once: Skip tour and Done store meshfolk.tourDone (tourDone.ts) and call
// api.markTourDone() (profiles.tour_done_at, every device). Either one is enough to keep
// the tour from starting again; a failed or offline call is sent again when the app is
// online. An app closed mid-tour starts it again from step 1.
//
// It starts by itself only on the profile the server sent since the app started (or the one
// onboarding wrote): src/lib/query.ts fetches it again after a restore, and the tour waits
// while that fetch runs or waits for the network. A tour that started by itself ends when the
// account finishes it elsewhere (shouldEndRun).
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { router, usePathname, type Href } from 'expo-router';
import { useCallback, useEffect } from 'react';

import { useMyProfile } from '@/features/auth/profileQuery';
import { useSession } from '@/features/auth/session';
import type { MyProfile } from '@/lib/api.types';
import { api } from '@/lib/backend';
import { nav, routes } from '@/lib/nav';
import { useIsOnline } from '@/lib/online';
import { queryKeys } from '@/lib/queryKeys';
import { createStore, useStore } from '@/lib/store';

import { AUTO_START_AFTER_MS, isTourPath, needsServerMark, shouldAutoStart, shouldEndRun, TOUR_STEPS, tourCopy, type TourStep } from './model';
import { markTourDoneHere, useTourDoneHere } from './tourDone';

type TourState = {
  /** The tour on screen, at `step` (0-based). null: no tour. */
  run: { step: number; mode: 'auto' | 'replay' } | null;
  /** Finished or skipped in this session: never starts by itself again until sign out. */
  endedFor: string | null;
};

// In memory only (no persistKey): an app closed mid-tour starts again from step 1.
// clearLocalStores() resets it on sign out.
const tourStore = createStore<TourState>({ run: null, endedFor: null });

// One mark_tour_done at a time.
let marking: Promise<void> | null = null;

function sendMark(client: QueryClient, userId: string): Promise<void> {
  if (marking) return marking;
  marking = api
    .markTourDone()
    .then((at) => {
      client.setQueryData<MyProfile | null>(queryKeys.myProfile(userId), (p) => (p ? { ...p, tour_done_at: at } : p));
    })
    .catch(() => {
      // Offline or failed: meshfolk.tourDone keeps it closed here; useTour sends it again.
    })
    .finally(() => {
      marking = null;
    });
  return marking;
}

/** Next, Back and Skip tour, shared by the card and the cut-out. */
function useTourActions() {
  const { userId, profile } = useSession();
  const client = useQueryClient();
  const serverKnows = Boolean(profile?.tour_done_at);

  const finish = useCallback(() => {
    tourStore.set((s) => ({ run: null, endedFor: userId ?? s.endedFor }));
    if (!userId) return;
    markTourDoneHere(userId);
    if (!serverKnows) void sendMark(client, userId);
  }, [client, serverKnows, userId]);

  const next = useCallback(() => {
    const run = tourStore.get().run;
    if (!run) return;
    if (run.step >= TOUR_STEPS.length - 1) finish();
    else tourStore.set((s) => ({ ...s, run: { ...run, step: run.step + 1 } }));
  }, [finish]);

  const back = useCallback(() => {
    const run = tourStore.get().run;
    if (!run || run.step === 0) return;
    tourStore.set((s) => ({ ...s, run: { ...run, step: run.step - 1 } }));
  }, []);

  return { next, back, skip: finish };
}

export type TourModel = {
  showing: boolean;
  stepIndex: number;
  count: string;
  title: string;
  sentence: string;
  nextLabel: string;
  /** null on step 1: no Back. */
  backLabel: string | null;
  skipLabel: string;
  path: TourStep['path'];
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
  const here = useTourDoneHere();
  const { run, endedFor } = useStore(tourStore);
  const path = usePathname();
  const client = useQueryClient();
  const online = useIsOnline();
  const actions = useTourActions();

  const tourDoneAt = profile ? profile.tour_done_at : undefined;
  const start = shouldAutoStart({
    onboarded: status === 'ready' && profile !== null,
    userId,
    tourDoneAt,
    profileFetch: profileQuery.fetchStatus,
    localRead: here.read,
    localDoneFor: here.userId,
    endedFor,
    running: run !== null,
    path,
  });
  useEffect(() => {
    if (!start) return undefined;
    const timer = setTimeout(() => tourStore.set((s) => (s.run ? s : { ...s, run: { step: 0, mode: 'auto' } })), AUTO_START_AFTER_MS);
    return () => clearTimeout(timer);
  }, [start]);

  // Finished on another device (or in another tab) while this one shows the tour it started
  // by itself: end it here too.
  const end = run !== null && shouldEndRun({ mode: run.mode, userId, tourDoneAt, localDoneFor: here.userId });
  useEffect(() => {
    if (end) tourStore.set((s) => (s.run?.mode === 'auto' ? { ...s, run: null } : s));
  }, [end]);

  // Finished here while offline (or the call failed): tell the server when online.
  const resend = online && status === 'ready' && needsServerMark({ userId, tourDoneAt, localDoneFor: here.userId, endedFor });
  useEffect(() => {
    if (resend && userId) void sendMark(client, userId);
  }, [client, resend, userId]);

  const step = run ? TOUR_STEPS[Math.min(run.step, TOUR_STEPS.length - 1)] : TOUR_STEPS[0];
  const stepIndex = run ? Math.min(run.step, TOUR_STEPS.length - 1) : 0;
  const onTabRoot = isTourPath(path);

  // The tour switches tabs itself. Off the tab roots (Your profile, a chat, Scan, a code
  // link) it waits, hidden, and goes on when the person comes back.
  useEffect(() => {
    if (run && onTabRoot && path !== step.path) router.navigate(step.path as Href);
  }, [onTabRoot, path, run, step.path]);

  const last = stepIndex === TOUR_STEPS.length - 1;
  return {
    showing: run !== null && onTabRoot && status === 'ready',
    stepIndex,
    count: tourCopy.count(stepIndex),
    title: step.title,
    sentence: step.sentence,
    nextLabel: last ? tourCopy.done : tourCopy.next,
    backLabel: stepIndex === 0 ? null : tourCopy.back,
    skipLabel: tourCopy.skip,
    path: step.path,
    onStepPath: path === step.path,
    targets: step.targets,
    tap: step.tap,
    scroller: step.scroller,
    ...actions,
  };
}

/** TourStage: hide the screens from screen readers while the tour shows; a tap in a `pass` cut-out moves on. */
export function useTourStage(): { hidden: boolean; onPassTap: () => void } {
  const { run } = useStore(tourStore);
  const path = usePathname();
  const { next } = useTourActions();
  return { hidden: run !== null && isTourPath(path), onPassTap: next };
}

/** Your profile: "Replay tour" starts the tour again from step 1, on Meet. */
export function useReplayTour(): { label: string; replay: () => void } {
  const replay = useCallback(() => {
    tourStore.set((s) => ({ ...s, run: { step: 0, mode: 'replay' } }));
    // Back to the tabs (Your profile sits above them); the tour then opens Meet itself.
    nav.back(routes.meet);
  }, []);
  return { label: tourCopy.replay, replay };
}
