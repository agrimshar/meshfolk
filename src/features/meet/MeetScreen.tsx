import { useIsFocused } from 'expo-router';
import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Button, icons, Screen, Text, usePopupSwitch, useToast } from '@/components';
import { useTourScroller, useTourTarget } from '@/features/tour/targets';
import { useTheme } from '@/theme';

import { BumpImpact, useBumpSquashStyle } from './BumpImpact';
import { BumpPill } from './BumpPill';
import { useMeet } from './hooks';
import { LiveCode } from './LiveCode';
import { AlreadyConnectedPopup } from './popups/AlreadyConnectedPopup';
import { CodeProblemPopup } from './popups/CodeProblemPopup';
import { ConnectedPopup } from './popups/ConnectedPopup';
import { useBump } from './useBump';
import { useMeetLayout } from './useMeetLayout';

/**
 * Meet tab (05 first run, 15, 54). Route: app/(tabs)/meet/index.tsx.
 *
 * Title (and the first-run line), my live code, Scan. Popups, one at a time and only while Meet
 * is the screen in view (they are app-wide modals, and Meet stays mounted under Scan and other
 * tabs): Connected (17, 55), Already connected (F22), and "That code has expired" after a link
 * that did not work, in that order. The owner's toast "Already connected with Sam." shows once.
 *
 * Tour targets (F17): the outer views `tour-meet-code` and `tour-meet-scan` (collapsable off,
 * so measureInWindow works on Android).
 *
 * Meet.html's 64px top and 40px gaps, and the 240px code, on a window of 662 or more. A
 * shorter window takes the room from the top, then the gaps, then the code (useMeetLayout,
 * meetLayout.ts), so Scan opens above the tab bar; the content scrolls only when even that is
 * not enough, and it ends 16px above the tab bar.
 *
 * Bump (bump handoff, useBump): the pill under Scan, outside `tour-meet-scan`; on impact the
 * content squashes (0.97 back to 1) and BumpImpact draws the shockwave and the finding discs
 * over it, under the popups. Where Bump is not available (web, no sensor) none of it shows.
 */
export function MeetScreen() {
  const theme = useTheme();
  const m = useMeet();
  const inView = useIsFocused();
  // The guided tour (F17) scrolls Meet to show its targets.
  const scrollRef = useTourScroller('meet');
  const scanRef = useTourTarget('meetScan');
  const toast = useToast();
  const popup = usePopupSwitch(inView ? m.popup : null);
  const { alreadyToast, alreadyToastShown } = m;
  const fit = useMeetLayout(m.subtitle !== null);
  const bump = useBump({ openScan: m.openScan });
  const squashStyle = useBumpSquashStyle(bump.impact);

  useEffect(() => {
    if (!alreadyToast) return;
    toast.show(alreadyToast);
    alreadyToastShown();
  }, [alreadyToast, alreadyToastShown, toast]);

  return (
    <Screen top={fit.top} padX={24}>
      <Animated.View style={[{ flex: 1, minHeight: 0 }, squashStyle]}>
        <ScrollView
          ref={scrollRef}
          onLayout={fit.onScrollLayout}
          style={{ flex: 1, minHeight: 0 }}
          contentContainerStyle={{ paddingBottom: fit.contentBottom }}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical={false}
        >
          <Text variant="display" accessibilityRole="header" onLayout={fit.onTitleLayout}>
            {m.title}
          </Text>
          {m.subtitle ? (
            <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[2] }} onLayout={fit.onSubtitleLayout}>
              {m.subtitle}
            </Text>
          ) : null}
          <View collapsable={false} testID="tour-meet-code" style={{ marginTop: fit.gap }}>
            <LiveCode code={m.code} size={fit.code} />
          </View>
          <View ref={scanRef} collapsable={false} testID="tour-meet-scan" style={{ marginTop: fit.gap }}>
            <Button label={m.scanLabel} icon={icons.scan} block onPress={m.openScan} />
          </View>
          {bump.available ? <BumpPill bump={bump} /> : null}
        </ScrollView>
      </Animated.View>
      {bump.available ? <BumpImpact controller={bump.impact} myFace={bump.myFace} /> : null}

      {popup.mounted === 'connected' ? (
        <ConnectedPopup
          connected={m.connected}
          showing={popup.visible}
          onClose={m.closeConnected}
          onSayHello={m.sayHello}
          sayHelloPending={m.sayHelloPending}
          sayHelloError={m.sayHelloError}
        />
      ) : null}
      {popup.mounted === 'already' ? (
        <AlreadyConnectedPopup
          already={m.already}
          visible={popup.visible}
          onClose={m.closeAlready}
          onMessage={m.messageAlready}
          messagePending={m.messagePending}
          messageError={m.messageError}
          onViewProfile={m.viewAlreadyProfile}
        />
      ) : null}
      {popup.mounted === 'expired' ? (
        <CodeProblemPopup
          visible={popup.visible && m.expired !== null}
          title={m.expired?.title ?? null}
          body={m.expired?.body ?? ''}
          actionLabel={m.expired?.action ?? ''}
          onAction={m.scanAgain}
          onClose={m.closeExpired}
        />
      ) : null}
    </Screen>
  );
}
