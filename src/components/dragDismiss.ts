import { Platform } from 'react-native';

/**
 * `keyboardDismissMode` of every list and page with a text field near it: a drag puts the keyboard
 * away. Not on the web: react-native-web would take the focus from the field at any scroll, also at
 * the one a list makes when the first letter leaves fewer rows, or when a message comes in. There the
 * browser looks after its own keyboard.
 */
export const dragDismiss = Platform.OS === 'web' ? 'none' : 'on-drag';
