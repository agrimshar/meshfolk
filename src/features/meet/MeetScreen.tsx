import { useEffect } from 'react';
import { ScrollView, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Button, icons, Screen, Text, useToast } from '@/components';
import { useTourScroller, useTourTarget } from '@/features/tour/targets';
import { useTheme } from '@/theme';

import { BumpFinding, BumpImpact, useBumpSquashStyle } from './BumpImpact';
import { BUMP_LINE, BumpButton, BumpLine } from './BumpButton';
import { useBump, useMeet } from './hooks';
import { LiveCode } from './LiveCode';
import { BumpSignPopup } from './popups/BumpSignPopup';
import { useMeetLayout } from './useMeetLayout';

/**
 * Meet tab (05 first run, 15, 54). Route: app/(tabs)/meet/index.tsx.
 *
 * One thing to show and one thing to press: my live code, as large as the window lets it be, and
 * Scan at the foot, always in view above the tab bar (meetLayout.ts). The title says "Your code.",
 * or "You're in." with "Now let them scan your code." for someone who joined from a code that is
 * over. Large text or a very short window: the part above Scan scrolls.
 *
 * Who I meet comes up over any screen, not only this one: MeetPopups. Only two quiet toasts about my
 * code show here: "Scanned. Give them a moment." when a phone camera opened it, and "Already
 * connected with Sam." on the second scan of one day.
 *
 * Bump (useBump) stands beside Scan where a phone can feel one, with one line over both. On impact
 * the content squashes (0.97 back to 1) under the shockwave (BumpImpact), two faces circle on the
 * code while it looks for the other phone (BumpFinding), and "Same on both phones?" comes up
 * (BumpSignPopup).
 *
 * Tour targets (F17): the outer views `tour-meet-code` and `tour-meet-scan` (collapsable off,
 * so measureInWindow works on Android).
 */
export function MeetScreen() {
  const theme = useTheme();
  const m = useMeet();
  // The guided tour (F17) scrolls Meet to show its targets.
  const scrollRef = useTourScroller('meet');
  const scanRef = useTourTarget('meetScan');
  const toast = useToast();
  const { note, noteShown } = m;
  const bump = useBump();
  const fit = useMeetLayout({ subtitle: m.subtitle !== null, foot: theme.space[14] + (bump.available ? BUMP_LINE : 0) });
  const squashStyle = useBumpSquashStyle(bump.impact);

  useEffect(() => {
    if (!note) return;
    toast.show(note);
    noteShown();
  }, [note, noteShown, toast]);

  const openScan = () => {
    bump.clear();
    m.openScan();
  };

  return (
    <Screen top={fit.top} padX={24}>
      <Animated.View style={[{ flex: 1, minHeight: 0 }, squashStyle]}>
        <ScrollView
          ref={scrollRef}
          onLayout={fit.onRoomLayout}
          style={{ flex: 1, minHeight: 0 }}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: fit.scrolls ? theme.space[4] : 0 }}
          showsVerticalScrollIndicator={false}
          alwaysBounceVertical={false}
        >
          <Text variant={fit.title} accessibilityRole="header" onLayout={fit.onTitleLayout}>
            {fit.titleOnly ? m.shortTitle : m.title}
          </Text>
          {m.subtitle && !fit.titleOnly ? (
            <Text variant="body" color="onSurfaceVariant" style={{ marginTop: theme.space[2] }} onLayout={fit.onSubtitleLayout}>
              {m.subtitle}
            </Text>
          ) : null}
          <View collapsable={false} testID="tour-meet-code" style={{ flexGrow: 1, justifyContent: 'center' }}>
            <LiveCode
              code={m.code}
              size={fit.code}
              over={bump.available ? <BumpFinding controller={bump.impact} myFace={bump.myFace} /> : null}
            />
          </View>
        </ScrollView>
        <View style={{ paddingBottom: fit.footBottom }}>
          {bump.available ? <BumpLine line={bump.line} roomy={!fit.largeText} /> : null}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: theme.space[3] }}>
            <View ref={scanRef} collapsable={false} testID="tour-meet-scan" style={{ flexGrow: 1000 }}>
              <Button label={m.scanLabel} accessibilityHint={m.scanHint} icon={icons.scan} block onPress={openScan} />
            </View>
            {bump.available ? <BumpButton bump={bump} /> : null}
          </View>
        </View>
      </Animated.View>
      {bump.available ? <BumpImpact controller={bump.impact} /> : null}
      <BumpSignPopup sign={bump.sign} />
    </Screen>
  );
}
