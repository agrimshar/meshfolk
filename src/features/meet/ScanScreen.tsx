import { CameraView } from 'expo-camera';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, EmptyState, IconButton, icons, Screen, StatusText, Text, useFrameInsets, Viewfinder, type ViewRef } from '@/components';
import { useTheme } from '@/theme';

import { useCameraAccess, useScanner, type CameraAccessModel, type ScannerModel } from './hooks';
import { CodeProblemPopup } from './popups/CodeProblemPopup';
import { ScannedCard } from './ScannedCard';
import { SCAN_BAR, SCAN_CAPTION_HEIGHT, SCAN_GAP, SCAN_PILL_HEIGHT, SCAN_TITLE_HEIGHT, scanLayout } from './scanLayout';
import { useActiveFocus } from './useActiveFocus';
import { sharpenWebCamera } from './webCamera';

/** Scan.html padding: 56 top, 40 bottom, 24 at the sides. */
const TOP = 56;
const BOTTOM = 40;
const SIDE = 24;
/** expo-camera sets its own constraints when the video loads; ask for the sharper picture after that. */
const SHARPEN_AFTER_MS = 300;

/**
 * Camera (16-Scan, 47-CameraOff, 48-ScanExpired; fix F11). Route: app/(tabs)/meet/scan.tsx.
 * The tabs layout hides the tab bar here; the meet layout sets the light status bar. Olive
 * night in both themes (Screen `camera`).
 *
 * - Scanning: the camera fills the screen. Over it, the Viewfinder veil with a clear square
 *   (scanLayout.ts), "Point at their code." above it, and under it the caption "It connects as
 *   soon as it reads." (while another app's code stays in the picture: "That's not a Meshfolk
 *   code."; where the caption has no room the title says it) and an outlined "Show my code" pill. Top bar: Close camera on the left,
 *   the flashlight on the right (native only, while the camera is on). The scanner reads the
 *   whole camera picture, not only the square. When a code is read the brackets move in and
 *   turn accent, and the square dims under the scrim with a spinner while the code is used.
 * - Read: the camera stays, the square stays dim, and a card says who it was, with "Next person"
 *   (ScannedCard). It takes the place of the words around the square. Under another screen, behind
 *   App lock and while the app is not in front the camera is off.
 * - "That code has expired" (48) for a used, expired or foreign-world code; the same popup
 *   without a title for any other failure (offline, server). Both lead back to scanning.
 * - Camera access is off (47) when permission is refused; a browser has words of its own, and so
 *   has a camera that does not start (useCameraAccess).
 * - The top bar comes first in the tree (reading order: Close, flashlight, title) and is drawn
 *   over the camera layer with zIndex.
 */
export function ScanScreen() {
  const access = useCameraAccess();
  const scanner = useScanner();
  // Only in front: under a chat that was opened from the card, or behind App lock, a camera would go
  // on reading codes, and each one connects.
  const cameraOn = useActiveFocus().active && access.granted;

  return (
    <Screen camera top={TOP} bottom={BOTTOM} padX={SIDE}>
      <View style={styles.bar}>
        <IconButton icon={icons.close} accessibilityLabel={scanner.close.label} onPress={scanner.close.onPress} />
        {cameraOn && scanner.torch ? (
          <IconButton
            icon={scanner.torch.on ? icons.torchOn : icons.torchOff}
            accessibilityLabel={scanner.torch.label}
            onPress={scanner.torch.toggle}
          />
        ) : null}
      </View>
      {access.off ? (
        <CameraOff off={access.off} />
      ) : (
        <Scanning scanner={scanner} cameraOn={cameraOn} onCameraFailed={access.failed} />
      )}
    </Screen>
  );
}

function Scanning({
  scanner,
  cameraOn,
  onCameraFailed,
}: {
  scanner: ScannerModel;
  cameraOn: boolean;
  onCameraFailed: () => void;
}) {
  const theme = useTheme();
  const frame = useFrameInsets();
  const cameraBox = useRef<ViewRef>(null);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const [titleHeight, setTitleHeight] = useState(SCAN_TITLE_HEIGHT);
  const [pillHeight, setPillHeight] = useState(SCAN_PILL_HEIGHT);
  const [captionHeight, setCaptionHeight] = useState(SCAN_CAPTION_HEIGHT);
  const layout = box
    ? scanLayout({ ...box, top: frame.top(TOP), bottom: frame.bottom(BOTTOM), titleHeight, pillHeight, captionHeight })
    : null;
  const read = scanner.phase === 'connecting' || scanner.met !== null;
  const sides = { left: SIDE + frame.left, right: SIDE + frame.right };
  /** The card, and the title: at 24 the title just misses one line on a 320 wide phone. */
  const wide = { left: theme.space[4] + frame.left, right: theme.space[4] + frame.right };

  return (
    <View
      style={[StyleSheet.absoluteFill, styles.layer]}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        setBox((b) => (b && b.width === width && b.height === height ? b : { width, height }));
      }}
    >
      {cameraOn ? (
        <View ref={cameraBox} style={StyleSheet.absoluteFill}>
          <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            enableTorch={scanner.torch?.on ?? false}
            barcodeScannerSettings={scanner.barcodeScannerSettings}
            onBarcodeScanned={scanner.onBarcodeScanned}
            onMountError={onCameraFailed}
            onCameraReady={() => {
              setTimeout(() => sharpenWebCamera(cameraBox.current), SHARPEN_AFTER_MS);
            }}
          />
        </View>
      ) : null}
      {box && layout ? (
        <>
          <Viewfinder width={box.width} height={box.height} hole={layout.hole} read={read}>
            {read ? (
              <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: theme.colors.scrim }]}>
                {scanner.met ? null : <ActivityIndicator size="large" color={theme.colors.onCamera} />}
              </View>
            ) : null}
          </Viewfinder>
          {scanner.met ? (
            <View style={{ position: 'absolute', bottom: frame.bottom(BOTTOM), ...wide }}>
              <ScannedCard
                key={scanner.met.person.contactId}
                met={scanner.met}
                maxHeight={box.height - frame.top(TOP) - SCAN_BAR - SCAN_GAP - frame.bottom(BOTTOM)}
              />
            </View>
          ) : (
            <>
              <Text
                variant="display"
                color="onCamera"
                align="center"
                accessibilityRole="header"
                onLayout={(e) => setTitleHeight(Math.ceil(e.nativeEvent.layout.height))}
                style={{ position: 'absolute', top: layout.titleTop, ...wide }}
              >
                {scanner.foreign && !layout.caption ? scanner.caption : scanner.hint}
              </Text>
              <View style={{ position: 'absolute', top: layout.footTop, ...sides, alignItems: 'center', gap: SCAN_GAP }}>
                {layout.caption ? (
                  <Text
                    variant="caption"
                    color="onCamera"
                    align="center"
                    onLayout={(e) => setCaptionHeight(Math.ceil(e.nativeEvent.layout.height))}
                  >
                    {scanner.caption}
                  </Text>
                ) : null}
                <StatusText spokenOnly>{scanner.foreign ? scanner.caption : null}</StatusText>
                <View onLayout={(e) => setPillHeight(Math.ceil(e.nativeEvent.layout.height))}>
                  <Button label={scanner.showMyCode.label} variant="outline" size="sm" onPress={scanner.showMyCode.onPress} />
                </View>
              </View>
            </>
          )}
        </>
      ) : null}

      <CodeProblemPopup
        visible={scanner.problem !== null}
        title={scanner.problem?.title ?? null}
        body={scanner.problem?.body ?? ''}
        actionLabel={scanner.problem?.action ?? ''}
        onAction={scanner.scanAgain}
        onClose={scanner.scanAgain}
      />
    </View>
  );
}

function CameraOff({ off }: { off: NonNullable<CameraAccessModel['off']> }) {
  const theme = useTheme();
  return (
    <>
      <EmptyState icon={icons.cameraOff} title={off.title} body={off.body} bottomPadding={40} announced />
      <View style={{ gap: theme.space[2] }}>
        <Button label={off.action.label} block onPress={off.action.onPress} />
        <Button label={off.showMyCode.label} variant="text" block onPress={off.showMyCode.onPress} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'space-between', zIndex: 1 },
  layer: { zIndex: 0 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
