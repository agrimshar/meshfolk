import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { FullWindowOverlay } from 'react-native-screens';

/**
 * iOS: one layer over everything the app shows, an open popup too (a window of its own above the
 * app's). Only App lock uses it (src/features/settings/lock/AppLock.tsx). What is under it takes no
 * touch, and VoiceOver does not reach it.
 */
export function CoverLayer({ children }: { children: ReactNode }) {
  return (
    <FullWindowOverlay unstable_accessibilityContainerViewIsModal>
      <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
        {children}
      </View>
    </FullWindowOverlay>
  );
}
