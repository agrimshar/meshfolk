// Someone who joined in a browser is told nothing while the page is closed: the web has no pushes. So
// it says so once, at the moment a phone asks to send notifications (after the first connection or the
// first ask), and Settings says it for good. Words and rules here; WebNotice.tsx draws them.
//
// useWebNotice(room)     For the card in Network's row: { title, action, act(), dismiss() }, or null,
//                        which it is on every phone. `room`: false while something else has its place.
// useWebNoticePopup()    For PushHost: what the card's "What you can do" opens.
// webNoticeWords()       The words for this browser, or null on a phone.
import { useEffect } from 'react';
import { Linking, Platform } from 'react-native';

import { appStoreLink } from '@/features/meet/linkModel';
import { useAboutDue } from '@/features/onboarding/useAboutAfterConnecting';
import { useTourStage } from '@/features/tour/hooks';
import { env } from '@/lib/env';
import { appEvents } from '@/lib/events';
import { createStore, useStore } from '@/lib/store';

import { pushEngine } from './engine';
import { webNotice, webNoticeCopy, type WebNotice } from './webNoticeModel';

/** Null: nothing happened yet that somebody could answer. Forgotten at sign-out, like our card on a phone. */
const noticeStore = createStore<'due' | 'done' | null>(null, { persistKey: 'web-notice' });
const openStore = createStore(false);

const browser = Platform.OS === 'web' && pushEngine === null;

export function webNoticeWords(): WebNotice | null {
  if (!browser || typeof navigator === 'undefined') return null;
  const { userAgent } = navigator;
  const installed =
    (navigator as { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches === true;
  return webNotice({ userAgent, installed, store: appStoreLink({ web: true, userAgent, ios: env.appStoreIos, android: env.appStoreAndroid }) });
}

export type WebNoticeCard = { title: string; action: string; act: () => void; dismiss: () => void };

const over = () => noticeStore.set('done');

export function useWebNotice(room = true): WebNoticeCard | null {
  const due = useStore(noticeStore) === 'due';
  // The two steps after a first connection, and the tour, go first.
  const touring = useTourStage().hidden;
  const aboutDue = useAboutDue();
  if (!browser || !due || !room || touring || aboutDue) return null;
  const words = webNoticeWords();
  if (!words) return null;
  const { store } = words;
  return {
    title: webNoticeCopy.title,
    action: store ? webNoticeCopy.getApp : webNoticeCopy.how,
    act: () => {
      over();
      if (store) void Linking.openURL(store);
      else openStore.set(true);
    },
    dismiss: over,
  };
}

/** Once at the root: hears that something happened, and holds the popup. */
export function useWebNoticePopup(): { visible: boolean; words: WebNotice | null; close: () => void } {
  const visible = useStore(openStore);
  useEffect(() => {
    if (!browser) return undefined;
    const want = () => void noticeStore.ready.then(() => noticeStore.set((now) => now ?? 'due'));
    const off = [appEvents.connected.on((e) => (e.outcome === 'already' ? undefined : want())), appEvents.asked.on(want)];
    return () => off.forEach((stop) => stop());
  }, []);
  return { visible, words: visible ? webNoticeWords() : null, close: () => openStore.set(false) };
}
