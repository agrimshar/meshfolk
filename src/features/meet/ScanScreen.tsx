import { CameraView } from 'expo-camera';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, EmptyState, Figure, IconButton, icons, Screen, Text, Viewfinder } from '@/components';
import { ThemeProvider, useTheme } from '@/theme';

import { useCameraAccess, useScanner, type CameraAccessModel, type ScannerModel } from './hooks';
import { CodeProblemPopup } from './popups/CodeProblemPopup';

/** Scan.html spacing with no token: 64px from the title to the viewfinder; the scene is 140px tall. */
const VIEWFINDER_TOP = 64;
const SCENE_HEIGHT = 140;

/**
 * Camera (16-Scan, 47-CameraOff, 48-ScanExpired). Route: app/(tabs)/meet/scan.tsx. The tabs
 * layout hides the tab bar here. Olive night in both themes (Screen `camera`).
 *
 * - Scanning: the camera preview fills the viewfinder square (inset 4, radius 24, cover);
 *   the rest of the screen is the camera ground, as drawn. The scanner reads the whole camera
 *   picture, not only the square. While a code is being redeemed the square dims under the
 *   scrim with a spinner.
 * - "That code has expired" (48) for a used, expired or foreign-world code; the same popup
 *   without a title for any other failure (offline, server). Both lead back to scanning.
 * - Camera access is off (47) when permission is refused, or when the camera cannot start
 *   (no camera, camera busy); "Open Settings" asks again on the web, where there is no
 *   settings page, and opens the app's settings on a phone.
 */
export function ScanScreen() {
  const access = useCameraAccess();
  const scanner = useScanner();
  // The camera could not start although access was given (web: no camera, or it is in use).
  const [cameraFailed, setCameraFailed] = useState(false);
  const off = access.status === 'off' || cameraFailed;

  return (
    <Screen camera top={56} bottom={40} padX={24}>
      <View style={{ flexDirection: 'row' }}>
        <IconButton icon={icons.close} accessibilityLabel={scanner.closeLabel} onPress={scanner.close} />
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
        <Scanning
          scanner={scanner}
          cameraOn={access.status === 'granted'}
          onCameraFailed={() => setCameraFailed(true)}
        />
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
  // The scene stands at the foot only where it fits (not on an iPhone SE).
  const [footRoom, setFootRoom] = useState(0);

  return (
    <>
      <Text variant="display" accessibilityRole="header" style={{ marginTop: theme.space[6] }}>
        {scanner.hint}
      </Text>
      <View style={{ marginTop: VIEWFINDER_TOP }}>
        <Viewfinder>
          {cameraOn ? (
            <>
              <CameraView
                style={StyleSheet.absoluteFill}
                facing="back"
                barcodeScannerSettings={scanner.barcodeScannerSettings}
                onBarcodeScanned={scanner.onBarcodeScanned}
                onMountError={onCameraFailed}
              />
              {scanner.phase === 'connecting' ? (
                // The preview dims under the scrim and a spinner shows the code is being used.
                <View style={[StyleSheet.absoluteFill, styles.center, { backgroundColor: theme.colors.scrim }]}>
                  <ActivityIndicator size="large" color={theme.colors.onSurface} />
                </View>
              ) : null}
            </>
          ) : null}
        </Viewfinder>
      </View>
      <View
        style={{ flex: 1, minHeight: 0, justifyContent: 'flex-end', alignItems: 'center' }}
        onLayout={(e) => setFootRoom(e.nativeEvent.layout.height)}
      >
        {footRoom >= SCENE_HEIGHT ? (
          // Scan.html and ScanExpired.html draw the light `scan` scene (pale backing) on the
          // dark camera ground, not the Olive night copy the forced dark theme would pick.
          <ThemeProvider scheme="light">
            <Figure scene="scan" height={SCENE_HEIGHT} />
          </ThemeProvider>
        ) : null}
      </View>

      <CodeProblemPopup
        visible={scanner.phase === 'expired' || scanner.phase === 'error'}
        title={scanner.phase === 'expired' ? scanner.expired.title : null}
        body={scanner.phase === 'expired' ? scanner.expired.body : (scanner.error ?? '')}
        actionLabel={scanner.expired.action}
        onAction={scanner.scanAgain}
        onClose={scanner.scanAgain}
      />
    </>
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
  center: { alignItems: 'center', justifyContent: 'center' },
});
