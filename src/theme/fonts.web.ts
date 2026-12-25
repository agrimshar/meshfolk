// Font files, web. The iOS and Android files are in fonts.ts; read its header first.
//
// Serif: one variable woff2 (Source Serif 4 SemiBold, cut by scripts/build-fonts.py, 134 KB)
// with the optical size axis kept. Browsers set opsz to the font size by themselves
// (font-optical-sizing: auto), which is exactly how the frames render, so every serif style
// shares one family here. The static files of fonts.ts are the same letters at fixed sizes.
//
// Each file is named to the browser by the running app, not by the page (useAppFonts.web.ts). Until it
// is there, words stand in the browser's own font (type.ts).
import { GoogleSansFlex_400Regular } from '@expo-google-fonts/google-sans-flex/400Regular';
import { GoogleSansFlex_500Medium } from '@expo-google-fonts/google-sans-flex/500Medium';

import { sansFamilies, serifFamilyName } from './fontNames';

const SERIF = 'MeshfolkSerif';

/** Keys are the family names used in styles. */
export const fontAssets: Record<string, number> = {
  [sansFamilies[400]]: GoogleSansFlex_400Regular,
  [sansFamilies[500]]: GoogleSansFlex_500Medium,
  // woff2 is a Metro asset extension; eslint-config-expo's asset allow-list just omits it.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  [SERIF]: require('@/assets/fonts/meshfolk-serif-600-opsz.woff2'),
};

/** Family name of the serif at a font size: the variable file for every size. */
export const serifFamily = (size: number): string => {
  serifFamilyName(size); // same sizes as native: throws for a size without a static file
  return SERIF;
};
