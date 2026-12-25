import { useRef } from 'react';
import { Platform, type KeyDownEvent, type KeyUpEvent } from 'react-native';

const escape = (e: KeyDownEvent | KeyUpEvent) => (e.nativeEvent as unknown as KeyboardEvent).key === 'Escape';

/**
 * Web: Escape closes the part that is open inside a View, and nothing round it. Spread the
 * result on the View. `close` is null while nothing is open: then Escape is the popup's again.
 * The popup listens for the key coming up (react-native-web's Modal), so the whole press is kept
 * from it; focus must stay inside the View as the part closes. Native: nothing.
 */
export function useEscape(close: (() => void) | null) {
  const pressed = useRef(false);
  if (Platform.OS !== 'web') return null;
  return {
    onKeyDownCapture: (e: KeyDownEvent) => {
      pressed.current = false;
      if (!close || !escape(e)) return;
      pressed.current = true;
      e.stopPropagation();
      close();
    },
    onKeyUp: (e: KeyUpEvent) => {
      if (!pressed.current || !escape(e)) return;
      pressed.current = false;
      e.stopPropagation();
    },
  };
}
