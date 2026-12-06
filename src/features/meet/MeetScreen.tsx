import { useIsFocused } from 'expo-router';
import { ScrollView } from 'react-native';

import { Button, icons, Screen, Text } from '@/components';
import { useTheme } from '@/theme';

import { useMeet } from './hooks';
import { LiveCode } from './LiveCode';
import { CodeProblemPopup } from './popups/CodeProblemPopup';
import { ConnectedPopup } from './popups/ConnectedPopup';

/** Meet.html: 40px between the title and the code, and between the code and Scan. */
const SECTION_GAP = 40;

/**
 * Meet tab (05 first run, 15, 54). Route: app/(tabs)/meet/index.tsx.
 *
 * Title (and the first-run line), my live code, Scan. The Connected popup (17, 55) and
 * "That code has expired" after a link that did not work. Popups show only while Meet is the
 * screen in view: they are app-wide modals, and Meet stays mounted under Scan and other tabs.
 * One popup at a time: if both are set, Connected shows first and the expired one after it.
 *
 * The content scrolls only when the phone is shorter than the frame (iPhone SE), so Scan
 * can always be reached above the tab bar.
 */
export function MeetScreen() {
  const theme = useTheme();
  const m = useMeet();
  const inView = useIsFocused();

  return (
    <Screen top={64} padX={24}>
      <ScrollView
        style={{ flex: 1, minHeight: 0 }}
        contentContainerStyle={{ paddingBottom: theme.layout.tabBarClearance }}
        showsVerticalScrollIndicator={false}
        alwaysBounceVertical={false}
      >
        <Text variant="display" accessibilityRole="header">
          {m.title}
        </Text>
        {m.subtitle ? (
          <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[2] }}>
            {m.subtitle}
          </Text>
        ) : null}
        <LiveCode code={m.code} style={{ marginTop: SECTION_GAP }} />
        <Button
          label={m.scanLabel}
          icon={icons.scan}
          block
          onPress={m.openScan}
          style={{ marginTop: SECTION_GAP }}
        />
      </ScrollView>

      <ConnectedPopup
        connected={m.connected}
        showing={inView}
        onClose={m.closeConnected}
        onSayHello={m.sayHello}
        sayHelloPending={m.sayHelloPending}
        sayHelloError={m.sayHelloError}
      />
      <CodeProblemPopup
        visible={m.expired !== null && m.connected === null && inView}
        title={m.expired?.title ?? null}
        body={m.expired?.body ?? ''}
        actionLabel={m.expired?.action ?? ''}
        onAction={m.scanAgain}
        onClose={m.closeExpired}
      />
    </Screen>
  );
}
