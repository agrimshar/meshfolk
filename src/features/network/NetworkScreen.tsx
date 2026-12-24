import { useRef, useState, type ReactNode } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';

import {
  NetworkGraph,
  Screen,
  ScreenState,
  SearchBar,
  StatusText,
  useFrameInsets,
  useLineHeight,
  usePopupSwitch,
  type TextInputRef,
} from '@/components';
import { RequestPopup } from '@/features/inbox/popups/RequestPopup';
import { ThankPopup } from '@/features/introduce/popups/ThankPopup';
import { useTourTarget } from '@/features/tour/targets';
import { nativeScreenReaderHidden } from '@/lib/accessibility';
import { useFontScale, useTheme } from '@/theme';

import { EmptyNetwork } from './EmptyNetwork';
import { useFade } from './fade';
import { homeLayout, type HomeLayout } from './homeLayout';
import { HomeRow } from './HomeRow';
import { useNetwork, useNetworkSearch, useNextStep, useThreads, type AskTarget } from './hooks';
import { AskPopup } from './popups/AskPopup';
import { SearchPanel } from './SearchPanel';
import { SearchResults } from './SearchResults';
import { useCloseWhenLeft, useSearchExit, useSearchShortcuts } from './useSearchKeys';

/**
 * Network, the first screen of every day. Route: app/(tabs)/network/index.tsx.
 *
 * - The map of my people (NetworkGraph) fills the screen, behind the search bar and the row over the
 *   tab bar.
 * - That row holds "All people" and, most days not, one next step (HomeRow). homeLayout.ts keeps the
 *   room for a step also when there is none, so nobody on the map moves.
 * - The search bar opens on focus (web also `/`, or Cmd+K / Ctrl+K): a scrim over the paused map,
 *   and the panel with a few asks. Typing puts the results in place of the map. Only Cancel, the
 *   scrim, Escape and Android back close it; leaving the tab closes it when it is empty. On the web,
 *   Tab past the panel into the map closes it as Cancel does. On a phone the map under the scrim is
 *   hidden from the screen reader.
 * - Nobody met yet: EmptyNetwork, without a search bar.
 *
 * Tour targets: your face (testID network-me), the search bar (network-search-bar), All people
 * (network-all-people); empty, the face beside the title (network-profile).
 */
export function NetworkScreen() {
  const net = useNetwork();
  const next = useNextStep();
  const search = useNetworkSearch();
  const home = useHomeLayout();
  const frame = useFrameInsets();
  // The target stays while the popup closes, so its exit animation still shows it.
  const [ask, setAsk] = useState<{ open: boolean; target: AskTarget | null }>({ open: false, target: null });
  // The request popup of an "Asked" pill: mounted only while open or leaving.
  const [requestId, setRequestId] = useState<string | null>(null);
  const request = usePopupSwitch(requestId);
  const thanks = usePopupSwitch(next.thanks);
  const popupOpen = ask.open || requestId !== null || next.thanks !== null;

  const inputRef = useRef<TextInputRef>(null);
  // Open, at large text, the bar grows with its words: the panel hangs from where it ends.
  const [barHeight, setBarHeight] = useState(0);
  const searchBarRef = useTourTarget('networkSearch');

  const endSearch = () => {
    Keyboard.dismiss();
    inputRef.current?.blur();
    // iOS keeps a multiline input at its grown height when `value` is emptied from outside
    // (as in Composer): clearing it natively lets it shrink back to one line.
    if (Platform.OS !== 'web') inputRef.current?.clear();
    search.close();
  };
  const empty = net.status === 'empty' && !search.active;
  useSearchExit(search.expanded && !popupOpen, endSearch);
  useSearchShortcuts(!empty && !popupOpen, inputRef);
  useCloseWhenLeft(search.showExamples, endSearch);

  const thankPopup = thanks.mounted ? (
    <ThankPopup key={thanks.mounted.conversation_id} visible={thanks.visible} thanks={thanks.mounted} onClose={next.closeThanks} />
  ) : null;
  if (empty) {
    return (
      <>
        <EmptyNetwork net={net} home={home} next={next} />
        {thankPopup}
      </>
    );
  }

  const ready = net.status === 'ready' && !search.active;
  const atRest = ready && !search.expanded;

  return (
    <Screen title="Network" top={56} padX={16}>
      <View ref={searchBarRef} collapsable={false} testID="network-search-bar" onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)} style={styles.searchBar}>
        <SearchBar
          value={search.text}
          onChangeText={search.setText}
          placeholder={home.narrow ? search.copy.searchPlaceholderShort : search.copy.searchPlaceholder}
          accessibilityLabel={search.copy.searchLabel}
          onSubmit={() => {
            search.submit();
            Keyboard.dismiss();
          }}
          ask={{
            expanded: search.expanded,
            onFocus: search.open,
            onCancel: endSearch,
            cancelLabel: search.copy.cancel,
            ai: search.about.ai,
          }}
          inputRef={inputRef}
        />
        {search.showExamples ? (
          <SearchPanel
            {...search.about}
            examples={search.examples}
            onPick={(example) => {
              search.fillExample(example);
              Keyboard.dismiss();
            }}
            kept={search.openKept ? { label: search.copy.noMatch.see, open: search.openKept } : null}
            top={frame.top(56) + barHeight}
          />
        ) : null}
      </View>
      {/* After the search bar: the DOM order is the web Tab order. The bar's zIndex keeps it on top. */}
      {ready ? (
        <PeopleMap
          net={net}
          home={home}
          paused={search.expanded}
          onFocusInside={search.showExamples ? endSearch : undefined}
          underScrim={search.showExamples}
        />
      ) : null}
      {search.showExamples ? <Scrim onPress={endSearch} /> : null}
      {search.active ? (
        <FadeInFill>
          <StatusText spokenOnly>{search.spoken}</StatusText>
          <SearchResults
            search={search}
            onAsk={(target) => setAsk({ open: true, target })}
            onAsked={(id) => setRequestId(id)}
          />
        </FadeInFill>
      ) : net.status === 'loading' ? (
        <ScreenState state="loading" shape="network" underScrim={search.showExamples} />
      ) : net.status === 'error' ? (
        <ScreenState state="error" message={net.error} onRetry={net.retry} underScrim={search.showExamples} />
      ) : null}
      {atRest ? <HomeRow home={home} next={next} allPeople={{ label: net.copy.allPeople, onPress: net.openAllPeople }} /> : null}
      <AskPopup visible={ask.open} target={ask.target} onClose={() => setAsk((a) => ({ ...a, open: false }))} />
      {request.mounted ? (
        <RequestPopup
          key={request.mounted}
          visible={request.visible}
          requestId={request.mounted}
          onClose={() => setRequestId(null)}
        />
      ) : null}
      {thankPopup}
    </Screen>
  );
}

/** homeLayout() for this window and text size, and whether the search bar is too narrow for its question. */
function useHomeLayout(): HomeLayout & { narrow: boolean } {
  const { layout, space } = useTheme();
  const frame = useFrameInsets();
  const window = useWindowDimensions();
  const largeText = useFontScale() >= layout.largeText;
  const labelLine = useLineHeight('label');
  // SearchBar: 56px, or one line of text with 16px over and under it.
  const barBottom = frame.top(56) + Math.max(space[14], useLineHeight('body') + 2 * space[4]);
  const width = Math.min(window.width, layout.phoneColumn);
  const home = homeLayout({ height: window.height, barBottom, rowBottom: frame.bottom(layout.allPeopleBottom), labelLine, largeText });
  return { ...home, narrow: largeText || width < layout.compactWidth };
}

/**
 * The map, full bleed, fading in. `onFocusInside`, web only: keyboard focus reached a face (React's
 * onFocus bubbles). `underScrim`, on a phone only: the faces leave the screen reader; the web keeps
 * them reachable by Tab, which closes the bar.
 */
function PeopleMap({
  net,
  home,
  paused,
  onFocusInside,
  underScrim,
}: {
  net: ReturnType<typeof useNetwork>;
  home: HomeLayout;
  paused: boolean;
  onFocusInside?: () => void;
  underScrim: boolean;
}) {
  const { entering } = useFade();
  const meRef = useTourTarget('networkMe');
  const { joins, onJoinDrawn } = useThreads(paused);
  return (
    <Animated.View
      testID="network-bloom"
      style={StyleSheet.absoluteFill}
      entering={entering}
      onFocus={Platform.OS === 'web' ? onFocusInside : undefined}
      {...nativeScreenReaderHidden(underScrim)}
    >
      <NetworkGraph
        myFace={net.myFace}
        people={net.bloom.people}
        onPressPerson={net.openPerson}
        onPressMe={net.openProfile}
        paused={paused}
        insets={home.insets}
        joins={joins}
        onJoinDrawn={onJoinDrawn}
        meRef={meRef}
      />
    </Animated.View>
  );
}

/**
 * Over the map while the bar is open with no text. A tap closes the bar. Hidden from screen readers
 * and the Tab key: Cancel and Escape do the same.
 */
function Scrim({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  const { entering } = useFade();
  return (
    <Animated.View
      entering={entering}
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

/** Fills the rest of the column and fades in. */
function FadeInFill({ children }: { children: ReactNode }) {
  const { entering } = useFade();
  return (
    <Animated.View style={styles.fill} entering={entering}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  searchBar: { zIndex: 2 },
  scrim: { zIndex: 1 },
  fill: { flex: 1, minHeight: 0 },
});
