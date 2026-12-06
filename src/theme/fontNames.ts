// Font family names, shared by fonts.ts (iOS, Android) and fonts.web.ts. No font files here.
//
// Each (family, weight, size) of the type scale resolves to one family name. Never set
// fontWeight next to these names: each weight is its own family name, and fontWeight on a
// custom family makes iOS fall back to the system font and Android fake a bold.

/** Google Sans Flex: one static file per weight (the frames load 400 and 500). */
export const sansFamilies = {
  400: 'GoogleSansFlex_400Regular',
  500: 'GoogleSansFlex_500Medium',
} as const;

/**
 * Serif sizes (px) of the type scale. The frames load Source Serif 4 as a variable font, so
 * browsers set its optical size (`opsz`) to the font size: a 24px title is drawn with the
 * opsz 24 letters. Each size here has its own font file cut at opsz = size. Keep this list
 * in step with SERIF_SIZES in scripts/build-fonts.py.
 */
export const serifSizes = [22, 24, 26, 28, 30, 34, 56] as const;
export type SerifSize = (typeof serifSizes)[number];

/** Family name of the serif at one size. Throws for a size without a font file. */
export function serifFamilyName(size: number): `MeshfolkSerif_${SerifSize}` {
  if (!(serifSizes as readonly number[]).includes(size)) {
    throw new Error(
      `No serif font file for ${size}px. Add ${size} to serifSizes (src/theme/fontNames.ts) and SERIF_SIZES ` +
        `(scripts/build-fonts.py), run the build script, and add the file to src/theme/fonts.ts.`,
    );
  }
  return `MeshfolkSerif_${size as SerifSize}`;
}
