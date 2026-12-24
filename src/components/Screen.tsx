import { Asset } from 'expo-asset';
import { StatusBar } from 'expo-status-bar';
import { memo, useId, useRef, type ReactNode } from 'react';
import { Image, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

import { ThemeProvider, useTheme } from '@/theme';

import { Text } from './Text';
import { useClearOfToast, useHighestFloor } from './toastPlace';
import { useFrameInsets } from './useFrameInsets';
import { useScreenFocus } from './useScreenFocus';
import { useWebKeyboardScrollToEnd } from './useWebKeyboardInset';

export type ScreenProps = {
  children: ReactNode;
  /**
   * The title of a screen that draws none (Network with people in it). Web: a level 1 heading that
   * is read and not seen, first in the screen. Every other screen draws its own title.
   */
  title?: string;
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
   * Screens with a text field: lift content above the keyboard (KeyboardAvoidingView; Android draws
   * under its keyboard as iOS does, so the window does not shrink there either).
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
 * The ground of every route: `surface` with the paper layers over it (two soft corner tints
 * and a fine grain, see PaperGround), the frame's padding, safe areas, the status bar
 * style. The tints are the owner's one exception to "no gradients". Camera screens keep the
 * flat camera ground. Children lay out in a column (flex 1), like the .mf-ground frame.
 *
 * Full-bleed layers (the Network bloom) are absolutely filled children; they ignore the
 * padding. Put them after the controls drawn over them (the DOM order is the web Tab order)
 * and give those controls a zIndex. Things pinned to an edge (tab bar, composer) are not children of
 * Screen; they position themselves with useFrameInsets.
 *
 * A toast (ToastProvider) lies on nothing: with no tab bar and no composer under it the content ends
 * above it while it shows.
 *
 * Web: the `main` landmark, and the box that decides where the keyboard focus goes when the screen
 * comes to the front: its title, or on a way back the control the person left (useScreenFocus).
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

type Tint = { color: string; opacity: number };

/** One corner tint: an SVG stretched over a box, a radial gradient from the corner (clear at the edge). */
function CornerTint({ id, tint, corner, width, height }: { id: string; tint: Tint; corner: 'topLeft' | 'bottomRight'; width: `${number}%`; height: `${number}%` }) {
  const c = corner === 'topLeft' ? 0 : 100;
  return (
    <Svg
      viewBox="0 0 100 100"
      preserveAspectRatio="none"
      width={width}
      height={height}
      style={corner === 'topLeft' ? { position: 'absolute', top: 0, left: 0 } : { position: 'absolute', bottom: 0, right: 0 }}
    >
      <Defs>
        <RadialGradient id={id} gradientUnits="userSpaceOnUse" cx={c} cy={c} r={100}>
          <Stop offset={0} stopColor={tint.color} stopOpacity={tint.opacity} />
          <Stop offset={1} stopColor={tint.color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={100} height={100} fill={`url(#${id})`} />
    </Svg>
  );
}

// grain.png resolves to assets/paper/grain@2x.png: a 160px tile that draws at 80 points. The exported
// web build asks for the plain name, so the same picture is there under both.
const GRAIN = require('@/assets/paper/grain.png');
const GRAIN_TILE = 80;

/**
 * The grain layer (no props; the opacity is `useTheme().paper.grainOpacity`). It fills its
 * parent, takes no touches and is hidden from assistive technology. PaperGround uses it;
 * the web PhoneColumn draws it behind the column on a wide window. Native: an Image that repeats. Web: react-native-web's Image tiles at the
 * file's pixel size (160), not its point size, and does not let a style change that, so the
 * web draws the same file as a plain View with a CSS background at 80px.
 */
export function PaperGrain() {
  const opacity = useTheme().paper.grainOpacity;
  const hidden = {
    pointerEvents: 'none',
    'aria-hidden': true,
    accessibilityElementsHidden: true,
    importantForAccessibility: 'no-hide-descendants',
  } as const;
  if (Platform.OS === 'web') {
    const uri = Asset.fromModule(GRAIN).uri;
    const css = {
      backgroundImage: `url("${uri}")`,
      backgroundRepeat: 'repeat',
      backgroundSize: `${GRAIN_TILE}px ${GRAIN_TILE}px`,
    } as object;
    return <View {...hidden} style={[StyleSheet.absoluteFill, { opacity }, css]} />;
  }
  return <Image {...hidden} source={GRAIN} resizeMode="repeat" style={[StyleSheet.absoluteFill, { width: '100%', height: '100%', opacity }]} />;
}

/**
 * The paper over `surface`: top left tint, bottom right tint, grain. Fills the ground, takes
 * no touches, hidden from assistive technology. No state, no effects.
 */
const PaperGround = memo(function PaperGround() {
  const { paper } = useTheme();
  const key = useId().replace(/:/g, '');
  return (
    <View
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={StyleSheet.absoluteFill}
    >
      <CornerTint id={`mfPaperTL${key}`} tint={paper.tintTopLeft} corner="topLeft" width="90%" height="45%" />
      <CornerTint id={`mfPaperBR${key}`} tint={paper.tintBottomRight} corner="bottomRight" width="80%" height="40%" />
      <PaperGrain />
    </View>
  );
});

/** Web: read by a screen reader, seen by nobody. */
function HiddenTitle({ children }: { children: string }) {
  return (
    <View style={styles.hiddenTitle}>
      <Text accessibilityRole="header">{children}</Text>
    </View>
  );
}

const web = Platform.OS === 'web';
const styles = StyleSheet.create({
  hiddenTitle: { position: 'absolute', top: 0, left: 0, width: 1, height: 1, overflow: 'hidden', opacity: 0 },
});

function ScreenBody({ children, title, top = 56, bottom = 0, padX = 16, camera = false, keyboard = false, scroll = false }: ScreenProps) {
  const theme = useTheme();
  const frame = useFrameInsets();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const keepEnd = useWebKeyboardScrollToEnd(scrollRef);
  const ground = camera ? theme.colors.cameraGround : theme.colors.surface;
  // Where nothing floats at the foot a toast stands on the bare paper: the content ends above it.
  const floor = useHighestFloor();
  const clear = useClearOfToast(frame.bottom(bottom));
  const padding = {
    paddingTop: frame.top(top),
    paddingBottom: floor.still + floor.onKeyboard > 0 ? frame.bottom(bottom) : clear,
    paddingLeft: padX + frame.left,
    paddingRight: padX + frame.right,
  };
  const focus = useScreenFocus();
  const landmark = { ref: focus, role: web ? 'main' : undefined } as const;
  const statusBar = <StatusBar style={theme.scheme === 'dark' ? 'light' : 'dark'} />;
  const heading = web && title ? <HiddenTitle>{title}</HiddenTitle> : null;
  const body = scroll ? (
    <View {...landmark} style={{ flex: 1, backgroundColor: ground }}>
      {camera ? null : <PaperGround />}
      {statusBar}
      {heading}
      <ScrollView
        ref={keyboard ? scrollRef : undefined}
        onContentSizeChange={keyboard ? keepEnd : undefined}
        style={{ flex: 1 }}
        contentContainerStyle={[{ flexGrow: 1 }, padding]}
        keyboardShouldPersistTaps="handled"
        /* Web: under on-drag, react-native-web blurs the focused field on every scroll event, also the scroll that brings the field into view above the keyboard (useWebKeyboardScrollToEnd). The browser dismisses its own keyboard. */
        keyboardDismissMode={web ? 'none' : 'on-drag'}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </View>
  ) : (
    <View {...landmark} style={[{ flex: 1, backgroundColor: ground }, padding]}>
      {camera ? null : <PaperGround />}
      {statusBar}
      {heading}
      {children}
    </View>
  );
  if (!keyboard || web) return body;
  return (
    <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
      {body}
    </KeyboardAvoidingView>
  );
}
