// Font files, iOS and Android. The only place in the app that names a font file
// (web: fonts.web.ts; family names: fontNames.ts).
//
// Sans: Google Sans Flex 400 and 500, static TTFs from @expo-google-fonts. Same outlines and
// advance widths as the variable font the frames load.
//
// Serif: Source Serif 4 SemiBold (600), cut by scripts/build-fonts.py into assets/fonts/ as
// "Meshfolk Serif" (the licence reserves the name 'Source' for unmodified files). One static
// TTF per serif size, at optical size (opsz) = font size, because that is what browsers draw
// for the frames. A single static file has one optical size and runs 6 to 17% wider than
// the frames at these sizes.
//
// Loaded at runtime with expo-font's useFonts in app/_layout.tsx, which works in Expo Go;
// the splash screen stays up until they load.
import { GoogleSansFlex_400Regular } from '@expo-google-fonts/google-sans-flex/400Regular';
import { GoogleSansFlex_500Medium } from '@expo-google-fonts/google-sans-flex/500Medium';

import { sansFamilies, serifFamilyName, type SerifSize } from './fontNames';

const serifFiles: Record<SerifSize, number> = {
  22: require('@/assets/fonts/meshfolk-serif-600-opsz22.ttf'),
  24: require('@/assets/fonts/meshfolk-serif-600-opsz24.ttf'),
  26: require('@/assets/fonts/meshfolk-serif-600-opsz26.ttf'),
  28: require('@/assets/fonts/meshfolk-serif-600-opsz28.ttf'),
  30: require('@/assets/fonts/meshfolk-serif-600-opsz30.ttf'),
  34: require('@/assets/fonts/meshfolk-serif-600-opsz34.ttf'),
  56: require('@/assets/fonts/meshfolk-serif-600-opsz56.ttf'),
};

/** Pass to useFonts(). Keys are the family names used in styles. */
export const fontAssets: Record<string, number> = {
  [sansFamilies[400]]: GoogleSansFlex_400Regular,
  [sansFamilies[500]]: GoogleSansFlex_500Medium,
  ...Object.fromEntries(
    Object.entries(serifFiles).map(([size, file]) => [serifFamilyName(Number(size)), file]),
  ),
};

/** Family name of the serif at a font size: its own static file. */
export const serifFamily = (size: number): string => serifFamilyName(size);
