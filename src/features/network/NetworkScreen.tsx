import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { BackHandler, Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeIn, ReduceMotion } from 'react-native-reanimated';

import {
  Avatar,
  Button,
  EmptyState,
  focusRing,
  icons,
  NetworkGraph,
  Screen,
  ScreenHeader,
  SearchBar,
  useFrameInsets,
} from '@/components';
import { useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

import { useNetwork, useNetworkSearch, type AskTarget, type NetworkModel } from './hooks';
import { AskPopup } from './popups/AskPopup';
import { SearchResults } from './SearchResults';
import { ErrorState, LoadingState } from './states';

/**
 * Network tab (06, 07, 09, 52, 59; search 10, 19, 53; Ask popup 20, 61). Route:
 * app/(tabs)/network/index.tsx.
 *
 * Ready: the bloom fills the screen behind the glass search bar, with "All people" above
 * the tab bar. Typing a search replaces the bloom with results. The bloom unmounts while
 * a search is on (no idle motion to pay for); its layout is cached per people and screen
 * size, so it comes back exactly as it was. A search ends with the clear button, by
 * deleting the text, with Android back or with Escape on web.
 *
 * Empty (nobody met yet): the serif title, my avatar, the `alone` scene. No search bar.
 */
export function NetworkScreen() {
  const net = useNetwork();
  const search = useNetworkSearch();
  // The target stays while the popup closes, so its exit animation still shows it.
  const [ask, setAsk] = useState<{ open: boolean; target: AskTarget | null }>({ open: false, target: null });
  const closeAsk = useCallback(() => setAsk((a) => ({ ...a, open: false })), []);

  const endSearch = () => {
    Keyboard.dismiss();
    search.clear();
  };
  useSearchExit(search.active && !ask.open, endSearch);

  if (net.status === 'empty' && !search.active) return <EmptyNetwork net={net} />;

  const ready = net.status === 'ready' && !search.active;

  return (
    <Screen top={56} padX={16}>
      {ready ? <Bloom net={net} /> : null}
      <View style={styles.searchBar}>
        <SearchBar
          value={search.text}
          onChangeText={search.setText}
          placeholder={search.copy.searchPlaceholder}
          accessibilityLabel={search.copy.searchLabel}
          onSubmit={Keyboard.dismiss}
          onClear={endSearch}
          myFace={net.myFace}
          onPressAvatar={net.openProfile}
        />
      </View>
      {search.active ? (
        <FadeInFill>
          <SearchResults search={search} onAsk={(target) => setAsk({ open: true, target })} />
        </FadeInFill>
      ) : net.status === 'loading' ? (
        <LoadingState />
      ) : net.status === 'error' ? (
        <ErrorState text={net.error ?? ''} onRetry={net.retry} />
      ) : null}
      {ready ? <AllPeople label={net.copy.allPeople} onPress={net.openAllPeople} /> : null}
      <AskPopup visible={ask.open} target={ask.target} onClose={closeAsk} />
    </Screen>
  );
}

/** The bloom, full bleed behind the search bar (NetworkGraph fills its parent), fading in. */
function Bloom({ net }: { net: NetworkModel }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View style={StyleSheet.absoluteFill} entering={fadeIn(theme, reduceMotion)}>
      <NetworkGraph myFace={net.myFace} people={net.bloom.people} onPressPerson={net.openPerson} />
    </Animated.View>
  );
}

/** Fills the rest of the column and fades in over the standard 240ms (120ms with Reduce Motion). */
function FadeInFill({ children }: { children: ReactNode }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View style={styles.fill} entering={fadeIn(theme, reduceMotion)}>
      {children}
    </Animated.View>
  );
}

function fadeIn(theme: ReturnType<typeof useTheme>, reduceMotion: boolean) {
  return FadeIn.duration(reduceMotion ? theme.motion.durations.reduced : theme.motion.durations.standard).reduceMotion(
    ReduceMotion.Never,
  );
}

/** .mf-allpeople: a glass pill centred 108px above the bottom of the frame. */
function AllPeople({ label, onPress }: { label: string; onPress: () => void }) {
  const theme = useTheme();
  const frame = useFrameInsets();
  return (
    <View style={[styles.allPeople, { bottom: frame.bottom(theme.layout.allPeopleBottom) }]}>
      <Button
        label={label}
        variant="glass"
        size="sm"
        icon={icons.allPeople}
        onPress={onPress}
        style={{ alignSelf: 'center' }}
      />
    </View>
  );
}

/** 09-NetworkEmpty, 59-NetworkEmptyDark: the title with my avatar, then the `alone` scene. */
function EmptyNetwork({ net }: { net: NetworkModel }) {
  const theme = useTheme();
  return (
    <Screen top={56} padX={16}>
      <ScreenHeader
        kind="title"
        title={net.copy.title}
        right={
          <Pressable
            onPress={net.openProfile}
            accessibilityRole="button"
            accessibilityLabel={net.copy.profileLabel}
            // 32px avatar, 48px target.
            hitSlop={theme.space[2]}
            style={(state) => [
              { borderRadius: theme.radius.pill },
              focusRing(theme, (state as { focused?: boolean }).focused),
              { opacity: state.pressed ? 0.7 : 1 },
            ]}
          >
            <Avatar size="sm" face={net.myFace} />
          </Pressable>
        }
      />
      <EmptyState scene="alone" title={net.copy.empty.title} body={net.copy.empty.body} />
    </Screen>
  );
}

/**
 * While a search is on, Android back and Escape on web end it instead of leaving Network.
 * Off while the Ask popup is open: back and Escape close the popup first.
 */
function useSearchExit(active: boolean, exit: () => void) {
  const exitRef = useRef(exit);
  useEffect(() => {
    exitRef.current = exit;
  });

  useFocusEffect(
    useCallback(() => {
      if (!active || Platform.OS !== 'android') return undefined;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        exitRef.current();
        return true;
      });
      return () => sub.remove();
    }, [active]),
  );

  useEffect(() => {
    if (!active || Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') exitRef.current();
    };
    // Capture: react-native-web's TextInput stops keydown from bubbling.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [active]);
}

const styles = StyleSheet.create({
  searchBar: { zIndex: 1 },
  fill: { flex: 1, minHeight: 0 },
  allPeople: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1, pointerEvents: 'box-none' },
});
