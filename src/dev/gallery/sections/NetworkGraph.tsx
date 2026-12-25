import { useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Modal, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { useFrameCallback, useSharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';

import {
  Avatar,
  Button,
  Glass,
  Icon,
  icons,
  NetworkGraph,
  TabBar,
  TabBarItem,
  Text,
  useFrameInsets,
  type NetworkJoin,
  type NetworkPerson,
} from '@/components';
import { devPullPetal } from '@/components/network-graph/dev';
import { useTheme } from '@/theme';

import { defineSection } from '../types';
import { Frame, Sample } from '../ui';

// Network.html (4 people) and NetworkMany.html (the 8 closest of many), faces as drawn.
const FRAME_FOUR: NetworkPerson[] = [
  { id: 'sam', firstName: 'Sam', face: 1 },
  { id: 'dev', firstName: 'Dev', face: 3 },
  { id: 'noor', firstName: 'Noor', face: 4 },
  { id: 'kai', firstName: 'Kai', face: 5 },
];
const FRAME_EIGHT: NetworkPerson[] = [
  { id: 'sam', firstName: 'Sam', face: 1 },
  { id: 'priya', firstName: 'Priya', face: 2 },
  { id: 'dev', firstName: 'Dev', face: 3 },
  { id: 'noor', firstName: 'Noor', face: 4 },
  { id: 'kai', firstName: 'Kai', face: 5 },
  { id: 'maya', firstName: 'Maya', face: 2 },
  { id: 'leo', firstName: 'Leo', face: 3 },
  { id: 'ana', firstName: 'Ana', face: 4 },
];
const MORE_NAMES = ['Jun', 'Lena', 'Omar', 'Mae', 'Ari', 'Tomas', 'Ines', 'Yuki', 'Ravi', 'Zoe', 'Hugo', 'Nia'];
const HUNDRED: NetworkPerson[] = [
  ...FRAME_EIGHT,
  ...Array.from({ length: 92 }, (_, i) => ({ id: `met-${i}`, firstName: MORE_NAMES[i % MORE_NAMES.length], face: i % 8 })),
];

/** What a map of one to three people says under each name. */
const THREE = FRAME_FOUR.slice(0, 3).map((p, i) => ({ ...p, helps: [['Product design', 'Branding'], ['Backend', 'Postgres'], ['ML research']][i] }));
/** Two threads between people I introduced; the second draws itself. */
const JOINS: NetworkJoin[] = [
  { a: 'sam', b: 'kai', label: 'You introduced Sam and Kai' },
  { a: 'dev', b: 'maya', label: 'You introduced Dev and Maya', fresh: true },
];
/** The search bar and "All people", as Network draws them on the frame. */
const INSETS = { top: 112, bottom: 156 };

const SAMPLES: { key: string; label: string; people: NetworkPerson[]; arriving?: string[] }[] = [
  { key: '4', label: '4 people (06-Network, 52-NetworkDark)', people: FRAME_FOUR },
  { key: '100', label: '100 people: the 8 closest stand here (07-NetworkMany)', people: HUNDRED },
  { key: '8', label: '8 people, two introduced pairs', people: FRAME_EIGHT },
  { key: '3', label: '3 people: larger faces, with what each can help with', people: THREE },
  { key: '1', label: '1 person', people: THREE.slice(0, 1) },
  {
    key: 'new',
    label: '4 people, the last two take their places',
    people: FRAME_FOUR,
    arriving: ['noor', 'kai'],
  },
  {
    key: '0',
    label: '0 people: me, and the place of the first person',
    people: [],
  },
];

function NetworkGraphSection() {
  const params = useLocalSearchParams<{ bloom?: string; fps?: string; demo?: string }>();
  const [tapped, setTapped] = useState<string | null>(null);
  const full = SAMPLES.find((s) => s.key === params.bloom);
  const onPress = (id: string) => setTapped(id);

  return (
    <View style={{ gap: 20 }}>
      <Text variant="caption" color="onSurfaceVariant" testID="bloom-tapped">
        {tapped ? `Tapped: ${tapped}` : 'Tap a face to call onPressPerson (your own face: onPressMe); drag it to pull.'}
      </Text>
      {/* The full frame covers the samples: unmount them so they do not animate behind it
          and the frame-rate meter measures one bloom. */}
      {full
        ? null
        : SAMPLES.map((s) => (
            <Sample key={s.key} label={`${s.label}.`}>
              <View testID={`bloom-${s.key}`}>
                <Frame height={640}>
                  <NetworkGraph
                    myFace={0}
                    people={s.people}
                    insets={INSETS}
                    joins={JOINS}
                    arriving={s.arriving}
                    onPressPerson={onPress}
                    onPressMe={() => onPress('me')}
                    onPressJoin={(join) => setTapped(join.label)}
                  />
                </Frame>
              </View>
            </Sample>
          ))}
      {full ? (
        <FullFrame
          people={full.people}
          showFps={params.fps === '1'}
          demoPull={params.demo === 'pull'}
          tapped={tapped}
          onPress={onPress}
        />
      ) : null}
    </View>
  );
}

/**
 * Development only: the bloom at full screen with stand-ins for the Network chrome, to
 * compare with the frames (`?only=NetworkGraph&bloom=4`, `bloom=100`; `fps=1` adds a
 * frame-rate meter; `demo=pull` pulls one petal after another every 4 seconds, for
 * simulators where no finger can).
 */
function FullFrame({
  people,
  showFps,
  demoPull,
  tapped,
  onPress,
}: {
  people: NetworkPerson[];
  showFps: boolean;
  demoPull: boolean;
  tapped: string | null;
  onPress: (id: string) => void;
}) {
  const theme = useTheme();
  const frame = useFrameInsets();
  const petals = Math.min(people.length, 8);
  useEffect(() => {
    if (!demoPull || petals === 0) return undefined;
    let i = 0;
    const id = setInterval(() => {
      devPullPetal(i % petals);
      i += 1;
    }, 4000);
    return () => clearInterval(id);
  }, [demoPull, petals]);
  return (
    <Modal visible animationType="none" statusBarTranslucent>
      <GestureHandlerRootView style={{ flex: 1, backgroundColor: theme.colors.surface }}>
        <View style={{ flex: 1 }} testID="bloom-full">
          <NetworkGraph
            myFace={0}
            people={people}
            insets={{ top: frame.top(INSETS.top), bottom: frame.bottom(INSETS.bottom) }}
            joins={JOINS}
            onPressPerson={onPress}
            onPressMe={() => onPress('me')}
          />
          <View
            style={{ position: 'absolute', left: 16, right: 16, top: frame.top(56), pointerEvents: 'none' }}
          >
            <Glass radius={theme.radius.pill} style={{ height: theme.space[14], flexDirection: 'row', alignItems: 'center', gap: theme.space[3], paddingLeft: theme.space[4], paddingRight: theme.space[2] }}>
              <Icon icon={icons.search} />
              <Text color="onSurfaceVariant" style={{ flex: 1 }}>
                What do you need help with?
              </Text>
              <Icon icon={icons.ai} size="ai" color="accent" />
              <View style={{ padding: 4 }}>
                <Avatar face={0} size="sm" />
              </View>
            </Glass>
          </View>
          <View
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: frame.bottom(theme.layout.allPeopleBottom),
              flexDirection: 'row',
              justifyContent: 'center',
            }}
          >
            <View>
              <Button variant="glass" size="sm" icon={icons.allPeople} label="All people" onPress={() => {}} />
            </View>
          </View>
          <TabBar>
            {(['network', 'meet', 'inbox'] as const).map((t) => (
              <TabBarItem key={t} tab={t} isFocused={t === 'network'} dot={t === 'inbox'} onPress={() => {}} />
            ))}
          </TabBar>
          {showFps ? <FpsMeter /> : null}
          {tapped ? (
            <Text variant="caption" style={{ position: 'absolute', top: frame.top(20), left: 16 }} testID="bloom-full-tapped">
              Tapped: {tapped}
            </Text>
          ) : null}
        </View>
      </GestureHandlerRootView>
    </Modal>
  );
}

/**
 * Frame rate as the UI thread sees it (useFrameCallback: on iOS and Android the UI
 * thread, on web the main thread) and as the JS thread sees it (requestAnimationFrame).
 * Each line: the last 2 seconds, then the total since the meter started (skipping the
 * first 2 seconds of start-up). A frame is slow when it took more than 20 ms.
 */
function FpsMeter() {
  const theme = useTheme();
  const frame = useFrameInsets();
  const [ui, setUi] = useState('UI: measuring');
  const [js, setJs] = useState('JS: measuring');
  // [last timestamp, window start, frames, worst, slow, windows done, total frames, total ms, total slow]
  const st = useSharedValue([-1, -1, 0, 0, 0, 0, 0, 0, 0]);

  useFrameCallback((info) => {
    'worklet';
    const s = st.get().slice();
    const t = info.timestamp;
    if (s[0] >= 0) {
      const dt = t - s[0];
      s[2] += 1;
      if (dt > s[3]) s[3] = dt;
      if (dt > 20) s[4] += 1;
      if (s[5] > 0) {
        s[6] += 1;
        s[7] += dt;
        if (dt > 20) s[8] += 1;
      }
    } else {
      s[1] = t;
    }
    s[0] = t;
    if (t - s[1] >= 2000) {
      const line =
        'UI ' + ((s[2] * 1000) / (t - s[1])).toFixed(1) + ' fps, worst ' + s[3].toFixed(1) + ' ms, ' + s[4] + ' slow' +
        (s[6] > 0 ? ' | total ' + ((s[6] * 1000) / s[7]).toFixed(1) + ' fps, ' + s[8] + ' slow of ' + s[6] : '');
      scheduleOnRN(setUi, line);
      s[1] = t;
      s[2] = 0;
      s[3] = 0;
      s[4] = 0;
      s[5] += 1;
    }
    st.set(s);
  });

  useEffect(() => {
    let raf = 0;
    let begin = -1;
    let prev = -1;
    let n = 0;
    let max = 0;
    let slowJs = 0;
    let windows = 0;
    let totalN = 0;
    let totalMs = 0;
    let totalSlow = 0;
    const tick = (t: number) => {
      if (prev >= 0) {
        const dt = t - prev;
        n += 1;
        max = Math.max(max, dt);
        if (dt > 20) slowJs += 1;
        if (windows > 0) {
          totalN += 1;
          totalMs += dt;
          if (dt > 20) totalSlow += 1;
        }
      } else begin = t;
      prev = t;
      if (t - begin >= 2000) {
        setJs(
          `JS ${((n * 1000) / (t - begin)).toFixed(1)} fps, worst ${max.toFixed(1)} ms, ${slowJs} slow` +
            (totalN > 0 ? ` | total ${((totalN * 1000) / totalMs).toFixed(1)} fps, ${totalSlow} slow of ${totalN}` : ''),
        );
        begin = t;
        n = 0;
        max = 0;
        slowJs = 0;
        windows += 1;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <View
      testID="bloom-fps"
      style={{
        position: 'absolute',
        left: 16,
        right: 16,
        top: frame.top(120),
        padding: 4,
        borderRadius: theme.radius.sm,
        backgroundColor: theme.colors.surfaceContainer,
        pointerEvents: 'none',
      }}
    >
      <Text variant="caption" testID="bloom-fps-ui">
        {ui}
      </Text>
      <Text variant="caption" testID="bloom-fps-js">
        {js}
      </Text>
    </View>
  );
}

export default defineSection({
  title: 'NetworkGraph',
  file: 'src/components/NetworkGraph.tsx (owned by the graph agent)',
  status: 'built',
  order: 62,
  Component: NetworkGraphSection,
});
