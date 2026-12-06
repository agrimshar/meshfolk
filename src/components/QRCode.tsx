import { create as createQRMatrix } from 'qrcode';
import { useMemo, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { useTheme } from '@/theme';

import { decorativeSvg } from './decorative';
import { MeshfolkMark } from './MeshfolkMark';

/**
 * OWNED BY ANOTHER AGENT. Do not build it in a screen task; use it.
 *
 * The code itself (.mf-qr__box, .mf-qr__code, .mf-qr__logo). Build:
 * - Matrix: `QRCode.create(value, { errorCorrectionLevel: 'H' })` from the `qrcode`
 *   package (already installed). Error correction is always H; never L or M.
 * - Drawing: one react-native-svg <Svg> of `size` px, viewBox
 *   `-1.2 -1.2 {n + 2.4} {n + 2.4}` (n = module count, 1.2-module quiet zone inside the
 *   border). A `plate` rect fills it; each dark module is a 1x1 rounded square
 *   (corner radius 0.18) in `onPlate`, touching its neighbours. Finder squares use the
 *   same modules. One <Path> with all modules, not one element per module.
 * - Frame: 2px `on-surface` border, `radius-lg` corners, overflow hidden, the border
 *   inside the 240px.
 * - Centre: leave out the modules under a 46px circle (plus one module of margin), then
 *   a 46px `onPlate` disc with <MeshfolkMark size={26} color="plate" strokeWidth={1.4}/>.
 * - Colours are `plate` and `onPlate` in both themes. Never on glass, never on a card.
 * - Accessibility: role image, label "Your meshfolk code".
 * - Memoise the path on `value`; it changes once a minute.
 *
 * Used by: 05-MeetFirst, 15-Meet, 17-Connected, 36-TipMeet, 54-MeetDark,
 * 55-ConnectedDark.
 *
 * As built: one change from the frames. The three finder eyes are solid shapes with the
 * module's 0.18 outer corners, not 33 separate modules each; every other module is
 * drawn as in Meet.html. See eye() for why.
 *
 * Scanning (tests/e2e/qrcode-scan.mjs): a production link (70 characters) is
 * version 8, 49 modules, 4.6px a module at 240px. The cleared centre (113 modules, the
 * centre alignment pattern among them) costs at most 4 of the 13 codeword errors each
 * Reed-Solomon block can correct; decoding still holds with the clear circle 6 modules
 * wider in radius.
 */
export type QRCodeProps = {
  /** The full https link: connectUrl(token) from @/lib/links. */
  value: string;
  /** @default 240 */
  size?: number;
};

/** The frame the design draws at 240px (meshfolk.css .mf-qr__code, .mf-qr__logo). */
const DESIGN_SIZE = 240;
const BORDER = 2;
const DISC = 46;
const MARK = 26;
const MARK_STROKE = 1.4;
/** Quiet zone inside the border, in modules (the viewBox starts at -1.2). */
const QUIET = 1.2;
/** Modules kept clear between the disc edge and the nearest module centre. */
const DISC_MARGIN = 1;
const LABEL = 'Your meshfolk code';

/**
 * One dark module as a closed subpath: a 1x1 square with 0.18 corners, drawn clockwise
 * from (0.18, 0) as in Meet.html. It ends back at its start, so the next module is a
 * relative move by whole modules.
 */
const MODULE =
  'h0.64a0.18 0.18 0 0 1 0.18 0.18v0.64a0.18 0.18 0 0 1 -0.18 0.18' +
  'h-0.64a0.18 0.18 0 0 1 -0.18 -0.18v-0.64a0.18 0.18 0 0 1 0.18 -0.18z';

/**
 * A finder eye at (x, y): the 7x7 ring and the 3x3 core as solid shapes with the same
 * 0.18 outer corners as a module, so the eye's outline matches the module drawing. The
 * ring's 5x5 hole runs counter-clockwise, so the nonzero fill leaves it open.
 *
 * Solid, not 33 separate modules: where module corners meet they leave small light
 * gaps inside the eye, and jsQR and ZXing then often miss the eyes. Drawn from separate
 * modules, the design's own Meet.html code does not decode with either;
 * tests/e2e/qrcode-scan.mjs has the numbers.
 */
function eye(x: number, y: number): string {
  const corner = 'a0.18 0.18 0 0 1';
  return (
    `M${x + 0.18} ${y}h6.64${corner} 0.18 0.18v6.64${corner} -0.18 0.18` +
    `h-6.64${corner} -0.18 -0.18v-6.64${corner} 0.18 -0.18z` +
    `M${x + 1} ${y + 1}v5h5v-5z` +
    `M${x + 2.18} ${y + 2}h2.64${corner} 0.18 0.18v2.64${corner} -0.18 0.18` +
    `h-2.64${corner} -0.18 -0.18v-2.64${corner} 0.18 -0.18z`
  );
}

type Drawing = { count: number; d: string };

/**
 * The path for `value` at error correction H: the three eyes, then every other dark
 * module except those whose centre falls inside the disc plus DISC_MARGIN.
 * `discFraction` is the disc's diameter as a share of the drawn area (quiet zone
 * included).
 */
function drawModules(value: string, discFraction: number): Drawing {
  const { modules } = createQRMatrix(value, { errorCorrectionLevel: 'H' });
  const n = modules.size;
  const far = n - 7;
  const inEye = (x: number, y: number) => (y < 7 && (x < 7 || x >= far)) || (y >= far && x < 7);
  const clear = discFraction * (n + 2 * QUIET) * 0.5 + DISC_MARGIN;
  const clear2 = clear * clear;
  const mid = n / 2;
  const parts: string[] = [eye(0, 0), eye(far, 0), eye(0, far)];
  let first = true;
  let px = 0;
  let py = 0;
  for (let y = 0; y < n; y++) {
    const dy = y + 0.5 - mid;
    for (let x = 0; x < n; x++) {
      if (!modules.get(y, x) || inEye(x, y)) continue;
      const dx = x + 0.5 - mid;
      if (dx * dx + dy * dy < clear2) continue;
      parts.push(first ? `M${x + 0.18} ${y}` : `m${x - px} ${y - py}`, MODULE);
      first = false;
      px = x;
      py = y;
    }
  }
  return { count: n, d: parts.join('') };
}

/**
 * The meshfolk code: rounded olive-black modules on warm white, the mark on a disc in
 * the centre. Same colours in both themes so any camera reads it.
 *
 * @example <QRCode value={connectUrl(token)} />
 */
export function QRCode({ value, size = DESIGN_SIZE }: QRCodeProps): ReactNode {
  const theme = useTheme();
  const scale = size / DESIGN_SIZE;
  const inner = size - 2 * BORDER;
  const disc = DISC * scale;
  // The disc's diameter as a share of the drawn code (the area inside the border).
  const discFraction = disc / inner;
  const { count, d } = useMemo(() => drawModules(value, discFraction), [value, discFraction]);
  const box = count + 2 * QUIET;

  return (
    <View
      accessible
      role="img"
      accessibilityLabel={LABEL}
      style={[
        styles.frame,
        {
          width: size,
          height: size,
          borderWidth: BORDER,
          borderRadius: theme.radius.lg,
          borderColor: theme.colors.onSurface,
          backgroundColor: theme.colors.plate,
        },
      ]}
    >
      <Svg
        width={inner}
        height={inner}
        viewBox={`${-QUIET} ${-QUIET} ${box} ${box}`}
        style={StyleSheet.absoluteFill}
        {...decorativeSvg}
      >
        <Rect x={-QUIET} y={-QUIET} width={box} height={box} fill={theme.colors.plate} />
        <Path d={d} fill={theme.colors.onPlate} />
      </Svg>
      <View style={[styles.centre, { width: disc, height: disc, borderRadius: disc / 2, backgroundColor: theme.colors.onPlate }]}>
        <MeshfolkMark size={MARK * scale} color="plate" strokeWidth={MARK_STROKE} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  centre: { alignItems: 'center', justifyContent: 'center' },
});
