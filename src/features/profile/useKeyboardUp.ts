import { useEffect, useState } from 'react';
import { Keyboard, Platform } from 'react-native';

import { useWebKeyboardInset } from '@/components/useWebKeyboardInset';

/** True while an on-screen keyboard covers the foot of the screen, so what is pinned there can make room. */
export function useKeyboardUp(): boolean {
  const web = useWebKeyboardInset() > 0;
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (Platform.OS === 'web') return undefined;
    const subs = [Keyboard.addListener('keyboardDidShow', () => setUp(true)), Keyboard.addListener('keyboardDidHide', () => setUp(false))];
    return () => subs.forEach((sub) => sub.remove());
  }, []);
  return web || up;
}
