import { CameraView } from 'expo-camera';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, EmptyState, IconButton, icons, Screen, Text, useFrameInsets, Viewfinder, type ViewRef } from '@/components';
import { useTheme } from '@/theme';

import { useCameraAccess, useScanner, type CameraAccessModel, type ScannerModel } from './hooks';
import { CodeProblemPopup } from './popups/CodeProblemPopup';
import { SCAN_FOOT_HEIGHT, SCAN_TITLE_HEIGHT, scanLayout } from './scanLayout';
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
 *   soon as it reads." and an outlined "Show my code" pill. Top bar: Close camera on the left,
 *   the flashlight on the right (native only, while the camera is on). The scanner reads the
 *   whole camera picture, not only the square. When a code is read the brackets move in and
 *   turn accent, and the square dims under the scrim with a spinner while the code is used.
 * - "That code has expired" (48) for a used, expired or foreign-world code; the same popup
 *   without a title for any other failure (offline, server). Both lead back to scanning.
 * - Camera access is off (47) when permission is refused, or when the camera cannot start;
 *   unchanged.
 * - The top bar comes first in the tree (reading order: Close, flashlight, title) and is drawn
 *   over the camera layer with zIndex.
 */
export function ScanScreen() {
  const access = useCameraAccess();
  const scanner = useScanner();
  // The camera could not start although access was given (web: no camera, or it is in use).
  const [cameraFailed, setCameraFailed] = useState(false);
  const off = access.status === 'off' || cameraFailed;
  const cameraOn = !off && access.status === 'granted';

  return (
    <Screen camera top={TOP} bottom={BOTTOM} padX={SIDE}>
      <View style={styles.bar}>
        <IconButton icon={icons.close} accessibilityLabel={scanner.closeLabel} onPress={scanner.close} />
        {cameraOn && scanner.torch ? (
          <IconButton
            icon={scanner.torch.on ? icons.torchOn : icons.torchOff}
            accessibilityLabel={scanner.torch.label}
            onPress={scanner.torch.toggle}
          />
        ) : null}
      </View>
      {off ? (
        <CameraOff
          access={access}
          onOpenSettings={() => {
            setCameraFailed(false);
            access.openSettings();
          }}
        />
      ) : (
        <Scanning scanner={scanner} cameraOn={cameraOn} onCameraFailed={() => setCameraFailed(true)} />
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
  const [footHeight, setFootHeight] = useState(SCAN_FOOT_HEIGHT);
  const layout = box
    ? scanLayout({ ...box, top: frame.top(TOP), bottom: frame.bottom(BOTTOM), titleHeight, footHeight })
    : null;
  const sides = { left: SIDE + frame.left, right: SIDE + frame.right };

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
          <Viewfinder width={box.width} height={box.height} hole={layout.hole} read={scanner.phase === 'connecting'}>
            {scanner.phase === 'connecting' ? (
              <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: theme.colors.scrim }]}>
                <ActivityIndicator size="large" color={theme.colors.onCamera} />
              </View>
            ) : null}
          </Viewfinder>
          <Text
            variant="display"
            color="onCamera"
            align="center"
            accessibilityRole="header"
            onLayout={(e) => setTitleHeight(Math.ceil(e.nativeEvent.layout.height))}
            style={{ position: 'absolute', top: layout.titleTop, ...sides }}
          >
            {scanner.hint}
          </Text>
          <View
            onLayout={(e) => setFootHeight(Math.ceil(e.nativeEvent.layout.height))}
            style={{ position: 'absolute', top: layout.footTop, ...sides, alignItems: 'center', gap: theme.space[4] }}
          >
            <Text variant="caption" color="onCamera" align="center">
              {scanner.caption}
            </Text>
            <Button
              label={scanner.showMyCodeLabel}
              variant="outline"
              size="sm"
              onPress={scanner.showMyCode}
              style={{ alignSelf: 'center' }}
            />
          </View>
        </>
      ) : null}

      <CodeProblemPopup
        visible={scanner.phase === 'expired' || scanner.phase === 'error'}
        title={scanner.phase === 'expired' ? scanner.expired.title : null}
        body={scanner.phase === 'expired' ? scanner.expired.body : (scanner.error ?? '')}
        actionLabel={scanner.expired.action}
        onAction={scanner.scanAgain}
        onClose={scanner.scanAgain}
      />
    </View>
  );
}

function CameraOff({ access, onOpenSettings }: { access: CameraAccessModel; onOpenSettings: () => void }) {
  const theme = useTheme();
  return (
    <>
      <EmptyState icon={icons.cameraOff} title={access.copy.title} body={access.copy.body} bottomPadding={40} />
      <View style={{ gap: theme.space[2] }}>
        <Button label={access.copy.openSettings} block onPress={onOpenSettings} />
        <Button label={access.copy.showMyCode} variant="text" block onPress={access.showMyCode} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', justifyContent: 'space-between', zIndex: 1 },
  layer: { zIndex: 0 },
  center: { alignItems: 'center', justifyContent: 'center' },
});
