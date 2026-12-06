// Platform facts the UI branches on. Keep every such check here.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

/** Running inside Expo Go (no custom native config, so Apple and Google sign-in cannot work). */
export const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/** An iPhone (not an iPad, not web). */
export const isIPhone = Platform.OS === 'ios' && !Platform.isPad;

/**
 * A screen's status bar options (`statusBarStyle`, `statusBarHidden`, `statusBarAnimation` on
 * a Stack.Screen) may be set. False only in Expo Go on iOS: its Info.plist has
 * UIViewControllerBasedStatusBarAppearance NO, and react-native-screens answers each such
 * option with an error (a red box in development). There the app-level call
 * (`setStatusBarStyle` from expo-status-bar) sets the status bar instead. A build has YES
 * (Expo's prebuild template), and there iOS takes the status bar from the screens.
 */
export const screenSetsStatusBar = !(isExpoGo && Platform.OS === 'ios');

/**
 * Which sign-in buttons the Sign in screen shows (handoff, Onboarding):
 * Apple on iPhone only; Google everywhere; email everywhere. Apple and Google need a real
 * build or the web build, so Expo Go shows email only.
 */
export const signInMethods = {
  apple: isIPhone && !isExpoGo,
  google: !isExpoGo,
  email: true,
} as const;

/**
 * Web: the browser can blur what is behind an element (CSS backdrop-filter, either
 * spelling). False on iOS, Android and while rendering on the server.
 */
export function webSupportsBackdropFilter(): boolean {
  if (Platform.OS !== 'web' || typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return false;
  return CSS.supports('backdrop-filter', 'blur(1px)') || CSS.supports('-webkit-backdrop-filter', 'blur(1px)');
}
