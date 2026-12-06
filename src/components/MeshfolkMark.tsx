import Svg, { Circle, Path } from 'react-native-svg';

import { useTheme, type ColorToken } from '@/theme';

import { decorativeSvg } from './decorative';

export type MeshfolkMarkProps = {
  /** Drawn size in px. 14 in the wordmark disc, 26 in the QR centre disc. */
  size: number;
  /** Colour token for the strokes. Wordmark: `surface` (on an on-surface disc). QR centre: `plate`. */
  color: ColorToken;
  /** In viewBox units. 1.6 in the wordmark; 1.4 in the QR centre (.mf-qr__logo svg). @default 1.6 */
  strokeWidth?: number;
};

/**
 * The meshfolk mark: one node with three linked nodes, stroke only (from Main.html and
 * Meet.html, viewBox 30 68 14 14, stroke 1.6). Used by Wordmark and by QRCode's centre disc.
 */
export function MeshfolkMark({ size, color, strokeWidth = 1.6 }: MeshfolkMarkProps) {
  const theme = useTheme();
  return (
    <Svg
      width={size}
      height={size}
      viewBox="30 68 14 14"
      fill="none"
      stroke={theme.colors[color]}
      strokeWidth={strokeWidth}
      {...decorativeSvg}
    >
      <Circle cx={37} cy={75} r={2} />
      <Circle cx={32.2} cy={71} r={1.2} />
      <Circle cx={41.8} cy={71} r={1.2} />
      <Circle cx={37} cy={80.2} r={1.2} />
      <Path d="M33.2 71.7L35.4 73.8M40.8 71.7L38.6 73.8M37 77V79" />
    </Svg>
  );
}
