import { View } from 'react-native';

import { Button, Figure, Screen, Text, Wordmark } from '@/components';
import { CoverLayer } from '@/shell/CoverLayer';
import { useAppFonts, useTheme, useThemePreferenceReady } from '@/theme';

import { useAppLock } from './hooks';

/**
 * What stands in front of the app while App lock is on (rules: hooks.ts). Mounted once in
 * src/shell/AppProviders.tsx, over every screen and popup.
 *
 * covered: the paper and the wordmark, for the app switcher's picture on iOS (Android takes none: the
 * window is marked, engine.ts) and until the app is back. locked: a monster at a closed
 * door, "meshfolk is locked", "Unlock" (the phone's own question, asked once by itself) and "Sign
 * out", the way on for someone the phone does not know any more.
 */
export function AppLock() {
  const { space } = useTheme();
  const m = useAppLock();
  // Until then the splash screen stands here.
  const drawable = [useAppFonts(), useThemePreferenceReady()].every(Boolean);
  if (m.phase === 'open' || !drawable) return null;
  return (
    <CoverLayer>
      <Screen top={56} bottom={24} padX={24}>
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: space[5] }}>
          {m.phase === 'covered' ? (
            <Wordmark />
          ) : (
            <>
              <Figure scene="knock" height={170} />
              <Text variant="screenTitle" align="center" accessibilityRole="header">
                {m.title}
              </Text>
            </>
          )}
        </View>
        {m.phase === 'locked' ? (
          <View style={{ gap: space[2] }}>
            <Button label={m.unlockLabel} block loading={m.busy} onPress={m.unlock} />
            <Button label={m.signOutLabel} variant="text" block onPress={m.signOut} />
          </View>
        ) : null}
      </Screen>
    </CoverLayer>
  );
}
