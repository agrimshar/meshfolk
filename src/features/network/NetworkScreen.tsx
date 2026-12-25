import { useMemo, useRef, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, useWindowDimensions } from 'react-native';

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
import { useTourStage } from '@/features/tour/hooks';
import { useTourTarget } from '@/features/tour/targets';
import { nativeScreenReaderHidden } from '@/lib/accessibility';
import { useFontScale, useTheme } from '@/theme';

import { FadesIn } from './FadesIn';
import { FirstPerson } from './FirstPerson';
import { firstMap, homeLayout, type HomeLayout } from './homeLayout';
import { HomeRow } from './HomeRow';
import { useArrivals, useHomeCard, useNetwork, useNetworkSearch, useNextStep, useThreads, type AskTarget, type NetworkModel } from './hooks';
import { AskPopup } from './popups/AskPopup';
import { SearchPanel } from './SearchPanel';
import { SearchResults } from './SearchResults';
import { useCloseWhenLeft, useSearchExit, useSearchShortcuts } from './useSearchKeys';

/**
 * Network, the first screen of every day. Route: app/(tabs)/network/index.tsx.
 *
 * - The map of my people (NetworkGraph) fills the screen, behind the search bar and the row over the
 *   tab bar.
 * - That row holds "All people" and, most days not, one card, the next step (HomeRow). homeLayout.ts
 *   keeps the room for it also when there is none, so nobody on the map moves.
 * - Somebody I met since I last looked takes their place in front of me (useArrivals): the map keeps
 *   without them until nothing covers it. Then a toast says who it is.
 * - The search bar opens on focus (web also `/`, or Cmd+K / Ctrl+K): a scrim over the paused map,
 *   and the panel with a few asks. Typing puts the results in place of the map. Only Cancel, the
 *   scrim, Escape and Android back close it; leaving the tab closes it when it is empty. On the web,
 *   Tab past the panel into the map closes it as Cancel does. On a phone the map under the scrim is
 *   hidden from the screen reader.
 * - Nobody met yet: the same map, with me and an empty place, and FirstPerson under it. There is
 *   nobody to search, so no search bar.
 *
 * Tour targets: your face (testID network-me), the search bar (network-search-bar), All people
 * (network-all-people).
 */
export function NetworkScreen() {
  const net = useNetwork();
  const next = useNextStep();
  const search = useNetworkSearch();
  const { hidden: touring } = useTourStage();
  const arrivals = useArrivals(search.expanded || search.active || touring);
  const home = useHomeLayout();
  const frame = useFrameInsets();
  const { layout, space } = useTheme();
  const window = useWindowDimensions();
  // The target stays while the popup closes, so its exit animation still shows it.
  const [ask, setAsk] = useState<{ open: boolean; target: AskTarget | null }>({ open: false, target: null });
  // The request popup of an "Asked" pill: mounted only while open or leaving.
  const [requestId, setRequestId] = useState<string | null>(null);
  // An "Asked" pill's ask, or the one of a step that says it has closed.
  const request = usePopupSwitch(requestId ?? next.asked);
  const thanks = usePopupSwitch(next.thanks);
  const popupOpen = ask.open || requestId !== null || next.asked !== null || next.thanks !== null;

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
  const empty = (net.status === 'empty' || arrivals.first) && !search.active;
  useSearchExit(search.expanded && !popupOpen, endSearch);
  useSearchShortcuts(!empty && !popupOpen, inputRef);
  useCloseWhenLeft(search.showExamples, endSearch);

  // How high the words under a map with nobody are; the map waits for it, so it does not jump.
  const [wordsHeight, setWordsHeight] = useState(0);
  const comes = arrivals.arriving.length > 0;
  const ready = net.status === 'ready' && !empty && !search.active && arrivals.read;
  const atRest = ready && !search.expanded;
  const card = useHomeCard(next, atRest && !comes);
  const people = useMemo(
    () => (arrivals.waiting.size === 0 ? net.bloom.people : net.bloom.people.filter((p) => !arrivals.waiting.has(p.id))),
    [net.bloom.people, arrivals.waiting],
  );
  const firstTop = frame.top(space[10]);
  const mapInsets = useMemo(
    () => (empty ? { top: firstTop, bottom: wordsHeight } : home.insets),
    [empty, firstTop, wordsHeight, home.insets],
  );

  return (
    <Screen title={net.copy.title} top={56} padX={16}>
      {empty ? null : (
        <FadesIn
          ref={searchBarRef}
          collapsable={false}
          testID="network-search-bar"
          // It comes with the first person.
          at={comes}
          onLayout={(e) => setBarHeight(e.nativeEvent.layout.height)}
          style={styles.searchBar}
        >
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
        </FadesIn>
      )}
      {/* After the search bar: the DOM order is the web Tab order. The bar's zIndex keeps it on top. */}
      {ready || (empty && wordsHeight > 0) ? (
        <PeopleMap
          net={net}
          people={empty ? NOBODY : people}
          arrivals={arrivals}
          insets={mapInsets}
          paused={search.expanded}
          onFocusInside={search.showExamples ? endSearch : undefined}
          underScrim={search.showExamples}
        />
      ) : null}
      {search.showExamples ? <Scrim onPress={endSearch} /> : null}
      {search.active ? (
        <FadesIn style={styles.fill}>
          <StatusText spokenOnly>{search.spoken}</StatusText>
          <SearchResults
            search={search}
            onAsk={(target) => setAsk({ open: true, target })}
            onAsked={(id) => setRequestId(id)}
          />
        </FadesIn>
      ) : net.status === 'loading' ? (
        <ScreenState state="loading" shape="network" underScrim={search.showExamples} />
      ) : net.status === 'error' ? (
        <ScreenState state="error" message={net.error} onRetry={net.retry} underScrim={search.showExamples} />
      ) : null}
      {empty ? (
        <FirstPerson
          net={net}
          bottom={card ? home.insets.bottom + space[2] : frame.bottom(layout.tabBar.bottom + layout.tabBar.height) + space[4]}
          most={window.height - firstTop - firstMap(window.height)}
          card={card !== null}
          onHeight={setWordsHeight}
        />
      ) : null}
      {atRest || empty ? (
        <HomeRow
          home={home}
          card={card}
          allPeople={empty ? null : { label: net.copy.allPeople, onPress: net.openAllPeople }}
          aside={comes}
        />
      ) : null}
      <AskPopup visible={ask.open} target={ask.target} onClose={() => setAsk((a) => ({ ...a, open: false }))} />
      {request.mounted ? (
        <RequestPopup
          key={request.mounted}
          visible={request.visible}
          requestId={request.mounted}
          onClose={() => {
            setRequestId(null);
            next.closeAsked();
          }}
        />
      ) : null}
      {thanks.mounted ? (
        <ThankPopup key={thanks.mounted.conversation_id} visible={thanks.visible} thanks={thanks.mounted} onClose={next.closeThanks} />
      ) : null}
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

/** On the map before the first person comes. */
const NOBODY: NetworkModel['bloom']['people'] = [];

/**
 * The map, full bleed. It fades in the first time, and again after a search: on return from another
 * screen it stands there as it was. `onFocusInside`, web only: keyboard focus reached a face (React's
 * onFocus bubbles). `underScrim`, on a phone only: the faces leave the screen reader; the web keeps
 * them reachable by Tab, which closes the bar.
 */
function PeopleMap({
  net,
  people,
  arrivals,
  insets,
  paused,
  onFocusInside,
  underScrim,
}: {
  net: NetworkModel;
  people: NetworkModel['bloom']['people'];
  arrivals: ReturnType<typeof useArrivals>;
  insets: HomeLayout['insets'];
  paused: boolean;
  onFocusInside?: () => void;
  underScrim: boolean;
}) {
  const meRef = useTourTarget('networkMe');
  const threads = useThreads(people, paused || arrivals.arriving.length > 0);
  return (
    <FadesIn
      testID="network-bloom"
      style={StyleSheet.absoluteFill}
      onFocus={Platform.OS === 'web' ? onFocusInside : undefined}
      {...nativeScreenReaderHidden(underScrim)}
    >
      <NetworkGraph
        myFace={net.myFace}
        people={people}
        onPressPerson={net.openPerson}
        onPressMe={net.openProfile}
        paused={paused}
        insets={insets}
        arriving={arrivals.arriving}
        onArrived={arrivals.onArrived}
        {...threads}
        meRef={meRef}
      />
    </FadesIn>
  );
}

/**
 * Over the map while the bar is open with no text. A tap closes the bar. Hidden from screen readers
 * and the Tab key: Cancel and Escape do the same.
 */
function Scrim({ onPress }: { onPress: () => void }) {
  const theme = useTheme();
  return (
    <FadesIn style={[StyleSheet.absoluteFill, styles.scrim, { backgroundColor: theme.colors.scrim }]}>
      <Pressable
        onPress={onPress}
        accessible={false}
        importantForAccessibility="no-hide-descendants"
        focusable={false}
        style={StyleSheet.absoluteFill}
      />
    </FadesIn>
  );
}

const styles = StyleSheet.create({
  searchBar: { zIndex: 2 },
  scrim: { zIndex: 1 },
  fill: { flex: 1, minHeight: 0 },
});
