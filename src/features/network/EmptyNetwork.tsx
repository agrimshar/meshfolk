import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, EmptyState, focusRing, Screen, ScreenHeader, useFrameInsets } from '@/components';
import { useTourTarget } from '@/features/tour/targets';
import { useTheme } from '@/theme';

import type { HomeLayout } from './homeLayout';
import { HomeRow } from './HomeRow';
import { useKeptToast, type NetworkModel, type NextStepModel } from './hooks';
import { WriteDownPopup } from './popups/WriteDownPopup';

/**
 * Network before I have met anyone: a monster that waves, what will stand here, my code, and,
 * quietly, an ask that can already wait for the people I will meet. The next step, if there is one
 * (somebody scanned my code), stands over the tab bar, as it does on the map.
 */
export function EmptyNetwork({ net, home, next }: { net: NetworkModel; home: HomeLayout; next: NextStepModel }) {
  const theme = useTheme();
  const frame = useFrameInsets();
  const { empty } = net.copy;
  const [writing, setWriting] = useState(false);
  const sayKept = useKeptToast();
  // The tour's "Your people" step points here while there is no map.
  const profileRef = useTourTarget('networkProfile');
  return (
    <Screen top={56} padX={16}>
      <ScreenHeader
        kind="title"
        title={net.copy.title}
        right={
          <Pressable
            ref={profileRef}
            collapsable={false}
            testID="network-profile"
            onPress={net.openProfile}
            accessibilityRole="button"
            accessibilityLabel={net.copy.profileLabel}
            style={(state) => [
              // A 32px face in a 48px target.
              { padding: theme.space[2], margin: -theme.space[2], borderRadius: theme.radius.pill },
              focusRing(theme, (state as { focused?: boolean }).focused),
              { opacity: state.pressed ? theme.state.pressedQuiet : 1 },
            ]}
          >
            <Avatar size="sm" face={net.myFace} />
          </Pressable>
        }
      />
      {/* As wide as the screen and down to the tab bar, so a short phone still shows the picture. */}
      <View style={{ flex: 1, marginHorizontal: -theme.space[4] }}>
        <EmptyState
          scene="wave"
          title={empty.title}
          primaryAction={{ label: empty.showCode, onPress: net.showCode }}
          quietAction={net.openKept ? { label: empty.kept, onPress: net.openKept } : { label: empty.write, onPress: () => setWriting(true) }}
          bottomPadding={next.step ? home.insets.bottom : frame.bottom(theme.layout.tabBar.bottom + theme.layout.tabBar.height)}
        />
      </View>
      <HomeRow home={home} next={next} allPeople={null} />
      <WriteDownPopup visible={writing} onClose={() => setWriting(false)} onKept={sayKept} />
    </Screen>
  );
}
