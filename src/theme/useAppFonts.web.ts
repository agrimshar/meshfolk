import { Asset } from 'expo-asset';
import { useEffect, useState } from 'react';

import { fontAssets } from './fonts';

/** Long enough for files the browser already has, and for a good line. */
const WAIT_MS = 200;

async function load(): Promise<void> {
  const faces = Object.entries(fontAssets).map(
    ([family, file]) => new FontFace(family, `url(${JSON.stringify(Asset.fromModule(file).uri)})`, { display: 'swap' }),
  );
  faces.forEach((face) => document.fonts.add(face));
  await Promise.all(faces.map((face) => face.load()));
}

// The files start here, once the app's script runs, and not from the page: named in the page they
// would share a slow line with the script (a second later on a 3G phone), and nothing can use them
// before it. That is also why this is not expo-font, which writes them into the page.
const files = typeof document === 'undefined' ? null : load().catch(() => undefined);

let waited: Promise<unknown> | null = null;
/** One wait for the whole app, so everything that asks goes on together. */
const wait = () => (waited ??= Promise.race([files, new Promise((done) => setTimeout(done, WAIT_MS))]));

/**
 * Web: true when the app may render text. It waits for the font files a moment, so that a page that is
 * opened again has them from its first words. After that the words stand in the browser's own font
 * (type.ts) and change when the files are there.
 */
export function useAppFonts(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    void wait().then(() => {
      if (live) setReady(true);
    });
    return () => {
      live = false;
    };
  }, []);
  return ready;
}
