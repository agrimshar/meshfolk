import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { isAppOpen, onAppOpen } from '@/features/settings/lock/state';

/**
 * True while this screen is focused, the app is in the foreground (on the web: the page is visible)
 * and App lock does not stand before it, and the time that last began. The time is set in the same
 * callback as the flag, so the first render after a return already has it.
 */
export function useActiveFocus(): { active: boolean; since: number } {
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const [open, setOpen] = useState(isAppOpen);
  const [since, setSince] = useState(() => Date.now());
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
      setOpen(isAppOpen());
      setSince(Date.now());
      return () => setFocused(false);
    }, []),
  );
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      setForeground(s === 'active');
      if (s === 'active') setSince(Date.now());
    });
    return () => sub.remove();
  }, []);
  useEffect(
    () =>
      onAppOpen((next) => {
        setOpen(next);
        if (next) setSince(Date.now());
      }),
    [],
  );
  return { active: focused && foreground && open, since };
}
