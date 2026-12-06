import { Platform } from 'react-native';

// Web: was the last thing the person did a key press (true) or a pointer press (false)?
// The browser's :focus-visible rule, for React Native's `focused` state.
let keyboard = false;

if (Platform.OS === 'web' && typeof document !== 'undefined') {
  document.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Shift' && event.key !== 'Control' && event.key !== 'Alt' && event.key !== 'Meta') keyboard = true;
    },
    true,
  );
  document.addEventListener('pointerdown', () => { keyboard = false; }, true);
}

/** True when a focus ring should show: always on native (focus there comes from a keyboard or switch), on web only after a key press. */
export function isKeyboardFocus(): boolean {
  return Platform.OS !== 'web' || keyboard;
}
