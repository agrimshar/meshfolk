import { StatusBar } from 'expo-status-bar';
import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';

import { ThemeProvider, useTheme } from '@/theme';

import { useFrameInsets } from './useFrameInsets';

export type ScreenProps = {
  children: ReactNode;
  /**
   * Top padding as drawn in the frame's HTML (`padding-top` of the .mf-ground frame).
   * 56 on almost every screen, 64 on Meet, 60 on Sign in. Taller device insets are added
   * (see useFrameInsets). @default 56
   */
  top?: number;
  /**
   * Bottom padding as drawn. 0 on tab screens (the tab bar floats over content), 32 on
   * Sign in, Your profile and Introduced contact, 40 on onboarding, Connection profile
   * and the camera. @default 0
   */
  bottom?: number;
  /** Side padding as drawn: 16 (space-4, cards and lists) or 24 (space-6, text on the ground), 0 for chats. @default 16 */
  padX?: 0 | 16 | 24;
  /** Camera screens (Scan, Camera access off): Olive night in both themes, on the camera ground. */
  camera?: boolean;
  /** Screens with a text field: lift content above the keyboard (iOS). */
  keyboard?: boolean;
};

/**
 * The ground of every route: `surface`, the frame's padding, safe areas, the status bar
 * style. Children lay out in a column (flex 1), like the .mf-ground frame.
 *
 * Full-bleed layers (the Network bloom) go first as an absolutely filled child; they
 * ignore the padding. Things pinned to an edge (tab bar, composer) are not children of
 * Screen; they position themselves with useFrameInsets.
 *
 * Web and tablets: the 430px phone column is applied once around the whole app
 * (src/shell/PhoneColumn.tsx), so Screen never stretches wider.
 */
export function Screen(props: ScreenProps) {
  if (props.camera) {
    return (
      <ThemeProvider scheme="dark">
        <ScreenBody {...props} />
      </ThemeProvider>
    );
  }
  return <ScreenBody {...props} />;
}

function ScreenBody({ children, top = 56, bottom = 0, padX = 16, camera = false, keyboard = false }: ScreenProps) {
  const theme = useTheme();
  const frame = useFrameInsets();
  const body = (
    <View
      style={{
        flex: 1,
        backgroundColor: camera ? theme.colors.cameraGround : theme.colors.surface,
        paddingTop: frame.top(top),
        paddingBottom: frame.bottom(bottom),
        paddingLeft: padX + frame.left,
        paddingRight: padX + frame.right,
      }}
    >
      <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />
      {children}
    </View>
  );
  if (!keyboard || Platform.OS !== 'ios') return body;
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      {body}
    </KeyboardAvoidingView>
  );
}
