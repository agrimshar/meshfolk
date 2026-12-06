import { StatusBar } from 'expo-status-bar';
import { useRef, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View, type ScrollViewInstance } from 'react-native';

import { ThemeProvider, useTheme } from '@/theme';

import { useFrameInsets } from './useFrameInsets';
import { useWebKeyboardScrollToEnd } from './useWebKeyboardInset';

export type ScreenProps = {
  children: ReactNode;
  /**
   * Top padding as drawn in the frame's HTML (`padding-top` of the .mf-ground frame).
   * 56 on almost every screen, 64 on Meet (less on a short window, see
   * src/features/meet/meetLayout.ts), 60 on Sign in. Taller device insets are added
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
  /**
   * Screens with a text field: lift content above the keyboard (iOS: KeyboardAvoidingView).
   * Web: the whole page is already as tall as what shows above the keyboard
   * (followWebKeyboard in src/theme/web.ts); with `scroll` too, the content scrolls to its
   * end when the keyboard comes up and when it grows while the keyboard is up, so the foot
   * (Sign in) shows under the focused field.
   */
  keyboard?: boolean;
  /**
   * The content scrolls when it is taller than the screen (Sign in, Email sign-in). The
   * frame's padding moves inside the scroll, and a foot with marginTop 'auto' still sits at
   * the bottom when all fits. Leave it off on screens that scroll their own list.
   */
  scroll?: boolean;
};

/**
 * The ground of every route: `surface`, the frame's padding, safe areas, the status bar
 * style. Children lay out in a column (flex 1), like the .mf-ground frame.
 *
 * Full-bleed layers (the Network bloom) are absolutely filled children; they ignore the
 * padding. Put them after the controls drawn over them (the DOM order is the web Tab order)
 * and give those controls a zIndex. Things pinned to an edge (tab bar, composer) are not children of
 * Screen; they position themselves with useFrameInsets.
 *
 * Web and tablets: the 480px phone column is applied once around the whole app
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

function ScreenBody({ children, top = 56, bottom = 0, padX = 16, camera = false, keyboard = false, scroll = false }: ScreenProps) {
  const theme = useTheme();
  const frame = useFrameInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const keepEnd = useWebKeyboardScrollToEnd(scrollRef);
  const ground = camera ? theme.colors.cameraGround : theme.colors.surface;
  const padding = {
    paddingTop: frame.top(top),
    paddingBottom: frame.bottom(bottom),
    paddingLeft: padX + frame.left,
    paddingRight: padX + frame.right,
  };
  const statusBar = <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />;
  const body = scroll ? (
    <View style={{ flex: 1, backgroundColor: ground }}>
      {statusBar}
      <ScrollView
        ref={keyboard ? scrollRef : undefined}
        onContentSizeChange={keyboard ? keepEnd : undefined}
        style={{ flex: 1 }}
        contentContainerStyle={[{ flexGrow: 1 }, padding]}
        keyboardShouldPersistTaps="handled"
        /* Web: under on-drag, react-native-web blurs the focused field on every scroll event, also the scroll that brings the field into view above the keyboard (useWebKeyboardScrollToEnd). The browser dismisses its own keyboard. */
        keyboardDismissMode={Platform.OS === 'web' ? 'none' : 'on-drag'}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </View>
  ) : (
    <View style={[{ flex: 1, backgroundColor: ground }, padding]}>
      {statusBar}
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
