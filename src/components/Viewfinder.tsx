import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { useTheme } from '@/theme';

import { decorativeSvg } from './decorative';

/**
 * The scan target on the camera screen: a 260px square, centred, 64px below the
 * "Point at their code." title.
 * - `children` is the camera preview (<CameraView style={StyleSheet.absoluteFill}
 *   barcodeScannerSettings={{ barcodeTypes: ['qr'] }}/> from expo-camera), clipped to
 *   radius 24 and inset 4px so it sits inside the corners. Without children (gallery,
 *   permission pending) the square is empty on the camera ground.
 * - On top: four corner strokes from the frame, react-native-svg viewBox 0 0 260 260,
 *   stroke `on-surface` (the camera screen forces dark, so it is light), width 4, round
 *   caps, no fill:
 *   M4,56 V28 A24,24 0 0 1 28,4 H56 / M204,4 H232 A24,24 0 0 1 256,28 V56 /
 *   M256,204 V232 A24,24 0 0 1 232,256 H204 / M56,256 H28 A24,24 0 0 1 4,232 V204.
 * - Role image, label "Camera view. Scan a code".
 *
 * Used by: 16-Scan, 48-ScanExpired.
 */
export type ViewfinderProps = {
  children?: ReactNode;
};

const SIZE = 260;
/** The camera preview sits this far inside the square, so it stays within the corners. */
const INSET = 4;

/** The four corner strokes, in the 260 by 260 box of the frame (Scan.html). */
const corners = [
  'M4,56 V28 A24,24 0 0 1 28,4 H56',
  'M204,4 H232 A24,24 0 0 1 256,28 V56',
  'M256,204 V232 A24,24 0 0 1 232,256 H204',
  'M56,256 H28 A24,24 0 0 1 4,232 V204',
].join(' ');

export function Viewfinder({ children }: ViewfinderProps): ReactNode {
  const theme = useTheme();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Camera view. Scan a code"
      style={{ alignSelf: 'center', width: SIZE, height: SIZE }}
    >
      {children ? (
        <View
          style={{
            position: 'absolute',
            top: INSET,
            left: INSET,
            right: INSET,
            bottom: INSET,
            borderRadius: theme.radius.lg,
            overflow: 'hidden',
          }}
        >
          {children}
        </View>
      ) : null}
      <Svg
        width={SIZE}
        height={SIZE}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        fill="none"
        pointerEvents="none"
        style={StyleSheet.absoluteFill}
        {...decorativeSvg}
      >
        <Path
          d={corners}
          stroke={theme.colors.onSurface}
          strokeWidth={4}
          strokeLinecap="round"
          fill="none"
        />
      </Svg>
    </View>
  );
}
