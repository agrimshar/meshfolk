import type { ErrorBoundaryProps } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { AccessibilityInfo, Platform, useWindowDimensions, View } from 'react-native';
import { initialWindowMetrics, SafeAreaProvider } from 'react-native-safe-area-context';

import { Button, Figure, IconButton, Screen, Text } from '@/components';
import { icons } from '@/components/icons';
import { nav } from '@/lib/nav';
import { dropCachedData } from '@/lib/query';
import { failureDetails, report } from '@/lib/report';
import { ThemeProvider, useTheme } from '@/theme';

import { copyText } from './copyText';
import { PhoneColumn } from './PhoneColumn';
import { SystemBackground } from './SystemBackground';

/**
 * A screen that failed while it rendered, instead of a blank app. A route file exports one as
 * `ErrorBoundary`, and Expo Router shows it in the place of that route:
 *
 * - TabError: a tab's _layout. The tab bar and the other tabs keep working.
 * - RouteError: a screen over the tabs. With a way back.
 * - RootError: app/_layout.tsx, for everything else. The providers failed with the app, so it
 *   brings its own.
 *
 * "Try again" drops every cached copy of what the server sent, because a cached row that cannot
 * be drawn would fail again at every start, and draws the route anew. It never touches the
 * queue: messages and answers that wait are still there. "Copy details" copies the error code,
 * the route's pattern and the release, nothing else (src/lib/report.ts); where there is no
 * clipboard it shows them.
 *
 * Not in the design: copy decided here, flagged.
 */
export function TabError(props: ErrorBoundaryProps) {
  const theme = useTheme();
  return <ErrorScreen {...props} keepMe bottom={theme.layout.tabBarClearance} />;
}

export function RouteError(props: ErrorBoundaryProps) {
  return <ErrorScreen {...props} keepMe back />;
}

export function RootError(props: ErrorBoundaryProps) {
  useEffect(() => {
    void SplashScreen.hideAsync();
  }, []);
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <ThemeProvider>
        <SystemBackground>
          <PhoneColumn>
            <ErrorScreen {...props} />
          </PhoneColumn>
        </SystemBackground>
      </ThemeProvider>
    </SafeAreaProvider>
  );
}

const TITLE = 'Something went wrong on our side';
const BODY = 'Try again. Messages and answers waiting to send are still here.';

type ErrorScreenProps = ErrorBoundaryProps & {
  /** The app around this route still runs: keep my own profile row, which it stands on. */
  keepMe?: boolean;
  back?: boolean;
  /** Bottom padding, as Screen takes it. */
  bottom?: number;
};

function ErrorScreen({ error, retry, keepMe = false, back = false, bottom = 40 }: ErrorScreenProps) {
  const theme = useTheme();
  // On a short phone (320 x 568) a smaller figure leaves room for the way out.
  const figure = useWindowDimensions().height < 640 ? 110 : 170;
  const [details, setDetails] = useState<'hidden' | 'copied' | 'shown'>('hidden');

  useEffect(() => {
    report(error, 'screen');
  }, [error]);
  // The web reads the alert by itself.
  useEffect(() => {
    if (Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility(`${TITLE}. ${BODY}`);
  }, []);

  const tryAgain = () => {
    void dropCachedData({ keepMe }).then(retry);
  };
  const copy = () => {
    void copyText(failureDetails(error)).then((done) => {
      setDetails(done ? 'copied' : 'shown');
      if (done && Platform.OS !== 'web') AccessibilityInfo.announceForAccessibility('Copied');
    });
  };

  return (
    <Screen top={56} bottom={bottom} padX={24} scroll>
      {back ? (
        <IconButton icon={icons.back} accessibilityLabel="Back" onPress={() => nav.back()} style={{ marginLeft: -theme.space[2] }} />
      ) : null}
      <View style={{ flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: theme.space[6] }}>
        <Figure scene="tangle" height={figure} />
        <View accessibilityRole="alert" style={{ alignItems: 'center' }}>
          <Text variant="screenTitle" align="center" style={{ marginTop: theme.space[5] }}>
            {TITLE}
          </Text>
          <Text variant="emptyBody" color="onSurfaceVariant" align="center" style={{ marginTop: theme.space[2], maxWidth: 280 }}>
            {BODY}
          </Text>
        </View>
      </View>
      <Button label="Try again" block onPress={tryAgain} />
      <Button
        label={details === 'copied' ? 'Copied' : 'Copy details'}
        variant="text"
        block
        onPress={copy}
        style={{ marginTop: theme.space[2] }}
      />
      {details === 'shown' ? (
        <Text variant="caption" color="onSurfaceVariant" align="center" selectable accessibilityLiveRegion="polite">
          {failureDetails(error)}
        </Text>
      ) : null}
    </Screen>
  );
}
