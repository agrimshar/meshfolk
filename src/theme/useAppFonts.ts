import { useFonts } from 'expo-font';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';

import { fontAssets } from './fonts';

/** Longest wait for web font files before the app renders anyway (Chrome's font block period). */
const WEB_FONT_WAIT_MS = 3000;

/**
 * True when the app may render text: every font of `fontAssets` is loaded, or loading failed.
 *
 * Web with static rendering: the exported HTML already holds the @font-face rules, so
 * useFonts reports the fonts loaded at once, before the files arrive. Text then renders
 * invisible in fallback metrics and moves when the files land. Here the web also waits for
 * the browser to have each file (document.fonts.load), at most WEB_FONT_WAIT_MS.
 */
export function useAppFonts(): boolean {
  const [loaded, error] = useFonts(fontAssets);
  const [webFilesReady, setWebFilesReady] = useState(Platform.OS !== 'web');

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    let live = true;
    const done = () => {
      if (live) setWebFilesReady(true);
    };
    if (typeof document === 'undefined' || !document.fonts) {
      done();
      return;
    }
    const files = Promise.all(Object.keys(fontAssets).map((family) => document.fonts.load(`16px ${JSON.stringify(family)}`)));
    const timeout = new Promise((resolve) => setTimeout(resolve, WEB_FONT_WAIT_MS));
    Promise.race([files, timeout]).then(done, done);
    return () => {
      live = false;
    };
  }, []);

  return (loaded || error !== null) && webFilesReady;
}
