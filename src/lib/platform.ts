// Platform facts the UI branches on. Keep every such check here.
import Constants, { ExecutionEnvironment } from 'expo-constants';
import { Platform } from 'react-native';

/** Running inside Expo Go (no custom native config, so Apple and Google sign-in cannot work). */
export const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

/** An iPhone (not an iPad, not web). */
export const isIPhone = Platform.OS === 'ios' && !Platform.isPad;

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
