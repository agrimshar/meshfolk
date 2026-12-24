import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

/**
 * True while this screen is focused and the app is in the foreground (on the web: the page is
 * visible), and the time that last began. The time is set in the same callback as the flag, so
 * the first render after a return already has it.
 */
export function useActiveFocus(): { active: boolean; since: number } {
  const [focused, setFocused] = useState(false);
  const [foreground, setForeground] = useState(AppState.currentState !== 'background');
  const [since, setSince] = useState(() => Date.now());
  useFocusEffect(
    useCallback(() => {
      setFocused(true);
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
  return { active: focused && foreground, since };
}
