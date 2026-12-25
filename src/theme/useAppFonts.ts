import { useFonts } from 'expo-font';

import { fontAssets } from './fonts';

/**
 * True when the app may render text: every font of `fontAssets` is loaded, or loading failed. iOS and
 * Android, where the files are part of the app. The web waits for less: useAppFonts.web.ts.
 */
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts(fontAssets);
  return loaded || error !== null;
}
