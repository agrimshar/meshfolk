import { useFocusEffect, useIsFocused } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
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
  usePopupSwitch,
  type TextInputRef,
  type ViewRef,
} from '@/components';
import { RequestPopup } from '@/features/inbox/popups/RequestPopup';
import { useTourTarget } from '@/features/tour/targets';
import { nativeScreenReaderHidden, useReducedMotion } from '@/lib/accessibility';
import { useTheme } from '@/theme';

import { useNetwork, useNetworkSearch, type AskTarget, type NetworkModel } from './hooks';
import { AskPopup } from './popups/AskPopup';
import { SearchPanel } from './SearchPanel';
import { SearchResults } from './SearchResults';
import { ErrorState, LoadingState } from './states';

/**
 * Network tab (06, 07, 09, 52, 59; search 10, 19, 53; Ask popup 20, 61). Route:
 * app/(tabs)/network/index.tsx.
 *
 * Ready: the bloom fills the screen behind the glass search bar, with "All people" above
 * the tab bar. A tap on your own face opens Your profile (fixes handoff F9), where the
 * settings are. The face wears a glow ring (a turning ring and soft halos) so it reads as a
 * control; the search bar has no avatar here.
 *
 * The search bar opens on focus (fixes handoff F8; on web also `/` outside a text field,
 * or Cmd+K / Ctrl+K). Open with no text: a scrim over the paused bloom, the SearchPanel
 * (what AI does, example asks) under the bar, no "All people". Typing replaces the bloom
 * with results; deleting the text brings the panel back. The bloom unmounts while a
 * search is on (no idle motion to pay for); its layout is cached per people and screen
 * size, so it comes back exactly as it was. The bar closes (text cleared, bloom back)
 * only with Cancel, a tap on the scrim, Escape on web or Android back; leaving the tab
 * closes it too when it has no text. On web, keyboard focus that moves into the bloom
 * while the bar is open with no text (Tab past the last example) closes it as Cancel does,
 * and the focus stays on that face. On iOS and Android, while the bar is open with no text,
 * the bloom (and the loading or error state) under the scrim is hidden from VoiceOver and
 * TalkBack; All people is not drawn then.
 *
 * Tour targets (for measureInWindow): your face (testID network-me, the way to Your
 * profile), the search bar (network-search-bar) and the All people pill
 * (network-all-people); empty, the avatar next to the title (network-profile).
 *
 * Empty (nobody met yet): the serif title, my avatar, the `alone` scene. No search bar.
 */
export function NetworkScreen() {
  const net = useNetwork();
  const search = useNetworkSearch();
  // The target stays while the popup closes, so its exit animation still shows it.
  const [ask, setAsk] = useState<{ open: boolean; target: AskTarget | null }>({ open: false, target: null });
  const closeAsk = useCallback(() => setAsk((a) => ({ ...a, open: false })), []);
  // The request popup of an "Asked" pill (fixes F24, F25): mounted only while open or leaving.
  const [requestId, setRequestId] = useState<string | null>(null);
  const request = usePopupSwitch(requestId);
  const popupOpen = ask.open || requestId !== null;

  const inputRef = useRef<TextInputRef>(null);
  // Tour targets (F17 measures them).
  const meRef = useTourTarget('networkMe');
  const searchBarRef = useTourTarget('networkSearch');
  const allPeopleRef = useTourTarget('networkAllPeople');

  const endSearch = () => {
    Keyboard.dismiss();
    inputRef.current?.blur();
    // iOS keeps a multiline input at its grown height when `value` is emptied from outside
    // (as in Composer): clearing it natively lets it shrink back to one line.
    if (Platform.OS !== 'web') inputRef.current?.clear();
    search.close();
  };
  const pickExample = (example: string) => {
    search.fillExample(example);
    Keyboard.dismiss();
  };
  const empty = net.status === 'empty' && !search.active;
  useSearchExit(search.expanded && !popupOpen, endSearch);
  useSearchShortcuts(!empty && !popupOpen, inputRef);
  useCloseWhenLeft(search.showExamples, endSearch);

  if (empty) return <EmptyNetwork net={net} />;

  const ready = net.status === 'ready' && !search.active;

  return (
    <Screen top={56} padX={16}>
      <View ref={searchBarRef} collapsable={false} testID="network-search-bar" style={styles.searchBar}>
        <SearchBar
          value={search.text}
          onChangeText={search.setText}
          placeholder={search.copy.searchPlaceholder}
          accessibilityLabel={search.copy.searchLabel}
          onSubmit={Keyboard.dismiss}
          ask={{
            expanded: search.expanded,
            onFocus: search.open,
            onCancel: endSearch,
            cancelLabel: search.copy.cancel,
          }}
          inputRef={inputRef}
        />
        {search.showExamples ? (
          <SearchPanel line={search.copy.aiLine} examples={search.copy.examples} onPick={pickExample} />
        ) : null}
      </View>
      {/* After the search bar: the DOM order is the web Tab order. The bar's zIndex keeps it on top. */}
      {ready ? (
        <Bloom
          net={net}
          paused={search.expanded}
          meRef={meRef}
          onFocusInside={search.showExamples ? endSearch : undefined}
          underScrim={search.showExamples}
        />
      ) : null}
      {search.showExamples ? <Scrim onPress={endSearch} /> : null}
      {search.active ? (
        <FadeInFill>
          <SearchResults
            search={search}
            onAsk={(target) => setAsk({ open: true, target })}
            onAsked={(id) => setRequestId(id)}
          />
        </FadeInFill>
      ) : net.status === 'loading' ? (
        <LoadingState underScrim={search.showExamples} />
      ) : net.status === 'error' ? (
        <ErrorState text={net.error ?? ''} onRetry={net.retry} underScrim={search.showExamples} />
      ) : null}
      {ready && !search.expanded ? (
        <AllPeople label={net.copy.allPeople} onPress={net.openAllPeople} pillRef={allPeopleRef} />
      ) : null}
      <AskPopup visible={ask.open} target={ask.target} onClose={closeAsk} />
      {request.mounted ? (
        <RequestPopup
          key={request.mounted}
          visible={request.visible}
          requestId={request.mounted}
          onClose={() => setRequestId(null)}
        />
      ) : null}
    </Screen>
  );
}

/**
 * The bloom, full bleed behind the search bar (NetworkGraph fills its parent), fading in.
 * `paused` (the bar is open with no text): the idle motion stops under the scrim.
 * `onFocusInside`, web only: keyboard focus reached a face (React's onFocus bubbles).
 * `underScrim`, iOS and Android only: the faces leave the screen reader (fixes F8, F13); the
 * web keeps them reachable by Tab, which closes the bar (onFocusInside).
 */
function Bloom({
  net,
  paused,
  meRef,
  onFocusInside,
  underScrim = false,
}: {
  net: NetworkModel;
  paused: boolean;
  meRef: RefObject<ViewRef | null>;
  onFocusInside?: () => void;
  underScrim?: boolean;
}) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View
      testID="network-bloom"
      style={StyleSheet.absoluteFill}
      entering={fadeIn(theme, reduceMotion)}
      onFocus={Platform.OS === 'web' ? onFocusInside : undefined}
      {...nativeScreenReaderHidden(underScrim)}
    >
      <NetworkGraph
        myFace={net.myFace}
        people={net.bloom.people}
        onPressPerson={net.openPerson}
        onPressMe={net.openProfile}
        paused={paused}
        meRef={meRef}
      />
    </Animated.View>
  );
}

/**
 * Fixes handoff F8: the scrim over the bloom while the bar is open with no text. Full
 * bleed in theme.colors.scrim, fading in like the bloom. A tap closes the bar. Hidden
 * from screen readers and the Tab key: Cancel and Escape do the same.
 */
function Scrim({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  const reduceMotion = useReducedMotion();
  return (
    <Animated.View
      entering={fadeIn(theme, reduceMotion)}
      style={[StyleSheet.absoluteFill, styles.scrim, { backgroundColor: theme.colors.scrim }]}
    >
      <Pressable
        onPress={onPress}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        focusable={false}
        style={StyleSheet.absoluteFill}
      />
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
  return FadeIn.duration(reduceMotion ? theme.motion.durations.reduced : theme.motion.durations.standard)
    .easing(theme.motion.easings.standard)
    .reduceMotion(ReduceMotion.Never);
}

/** .mf-allpeople: a glass pill centred 108px above the bottom of the frame. */
function AllPeople({
  label,
  onPress,
  pillRef,
}: {
  label: string;
  onPress: () => void;
  pillRef: RefObject<ViewRef | null>;
}) {
  const theme = useTheme();
  const frame = useFrameInsets();
  return (
    <View style={[styles.allPeople, { bottom: frame.bottom(theme.layout.allPeopleBottom) }]}>
      {/* The tour measures this view: the pill itself, not the full-width row. */}
      <View ref={pillRef} collapsable={false} testID="network-all-people">
        <Button label={label} variant="glass" size="sm" icon={icons.allPeople} onPress={onPress} />
      </View>
    </View>
  );
}

/** 09-NetworkEmpty, 59-NetworkEmptyDark: the title with my avatar, then the `alone` scene. */
function EmptyNetwork({ net }: { net: NetworkModel }) {
  const theme = useTheme();
  // The tour's "Your people" step points here while there is no bloom.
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
 * While the search bar is open, Android back and Escape on web close it instead of leaving
 * Network. Off while the Ask popup is open: back and Escape close the popup first.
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

/**
 * Fixes handoff F8, web only: `/` (outside any text field) or Cmd+K / Ctrl+K focuses the
 * search bar, which opens it. On while Network is the focused screen and no popup is open.
 */
function useSearchShortcuts(enabled: boolean, inputRef: RefObject<TextInputRef | null>) {
  const focused = useIsFocused();
  useEffect(() => {
    if (!enabled || !focused || Platform.OS !== 'web' || typeof document === 'undefined') return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.isComposing) return;
      const commandK = e.key.toLowerCase() === 'k' && (e.metaKey || e.ctrlKey) && !e.altKey && !e.shiftKey;
      const slash = e.key === '/' && !e.metaKey && !e.ctrlKey && !e.altKey && !isTypingTarget(e.target);
      if (!commandK && !slash) return;
      // Keeps "/" out of the field and stops the browser's own Cmd+K / Ctrl+K.
      e.preventDefault();
      inputRef.current?.focus();
    };
    // Capture: react-native-web's TextInput stops keydown from bubbling.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [enabled, focused, inputRef]);
}

/** A field that takes typed text: "/" there is a character, not the shortcut. */
function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * Fixes handoff F8: leaving Network (another tab, a pushed screen) with the bar open and
 * no text closes it, so the scrim is not waiting on return. With text the search stays.
 */
function useCloseWhenLeft(openAndEmpty: boolean, close: () => void) {
  const latest = useRef({ openAndEmpty, close });
  useEffect(() => {
    latest.current = { openAndEmpty, close };
  });
  useFocusEffect(
    useCallback(
      () => () => {
        if (latest.current.openAndEmpty) latest.current.close();
      },
      [],
    ),
  );
}

const styles = StyleSheet.create({
  searchBar: { zIndex: 2 },
  scrim: { zIndex: 1 },
  fill: { flex: 1, minHeight: 0 },
  allPeople: { position: 'absolute', left: 0, right: 0, alignItems: 'center', zIndex: 1, pointerEvents: 'box-none' },
});
