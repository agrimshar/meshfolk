import type { ReactNode } from 'react';
import { BackHandler, Modal, Platform, View } from 'react-native';

import { useTheme } from '@/theme';

/**
 * Android (and the browser script's phone on the web): one layer over everything the app shows,
 * as the topmost dialog. Android back leaves the app. A popup that opened later would stand above
 * it, so App lock also holds the popups back (holdPopups). iOS: CoverLayer.ios.tsx.
 */
export function CoverLayer({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Modal
      visible
      animationType="none"
      statusBarTranslucent
      navigationBarTranslucent
      onRequestClose={() => {
        if (Platform.OS === 'android') BackHandler.exitApp();
      }}
    >
      <View style={{ flex: 1, backgroundColor: colors.surface }}>{children}</View>
    </Modal>
  );
}
